
import { type Quadstore } from '../quadstore.js';
import { type ApproximateSizeResult, type Pattern, type GetOpts, ResultType, type LevelQuery, type AbstractLevelWithApproximateSize } from '../types/index.js';
import { type AbstractLevel } from 'abstract-level';
import { openKeyCounter } from './keycounter.js';
import { getLevelQuery } from './index.js';
import { isAbstractLevelWithApproximateSize } from '../utils/stuff.js';

/**
 * Default maximum number of keys that `getApproximateSize()` scans when the
 * backend cannot estimate the size of a range, either because it does not
 * offer an `approximateSize()` method of its own or because that method
 * reports nothing for the range (e.g. data still in LevelDB's memtable).
 * Patterns matching fewer keys than this get an exact count; all others are
 * reported as having this many matches. Configurable per store through the
 * `approximateSizeScanLimit` constructor option.
 */
export const APPROXIMATE_SIZE_SCAN_LIMIT = 10_000;

/**
 * Default number of keys that `getApproximateSize()` reads before switching
 * from an exact count to an estimate, on backends that offer an
 * `approximateSize()` method. Ranges with fewer keys get an exact count.
 * Larger ranges are estimated by scaling the number of keys read by the
 * ratio between the size on disk of the whole range and that of the part
 * that was read, which cancels out the length of the range's keys.
 * Configurable per store through the `approximateSizeSampleSize` constructor
 * option.
 */
export const APPROXIMATE_SIZE_SAMPLE_SIZE = 1_000;

/**
 * Default number of keys that `getApproximateSize()` reads to calibrate its
 * estimate for ranges that are clearly larger than the sample size, i.e.
 * ranges whose size on disk exceeds `approximateSizeSampleSize` times
 * `approximateSizeMaxKeyBytes`. Configurable per store through the
 * `approximateSizeShortSampleSize` constructor option.
 */
export const APPROXIMATE_SIZE_SHORT_SAMPLE_SIZE = 100;

/**
 * Default upper bound on the size on disk of a single key, used to tell
 * ranges that are clearly larger than the sample size from those that are
 * not. Configurable per store through the `approximateSizeMaxKeyBytes`
 * constructor option.
 */
export const APPROXIMATE_SIZE_MAX_KEY_BYTES = 512;


const applyLimit = (size: number, opts: GetOpts): number => {
  return typeof opts.limit === 'number' ? Math.min(opts.limit, size) : size;
};

/**
 * Counts the keys in the range of `query`, for backends that cannot report
 * the size on disk of a range (e.g. memory-level, browser-level). Counting
 * stops at `approximateSizeScanLimit`, or at `opts.limit` if lower: ranges
 * with fewer keys get an exact count, `0` included, and all others are
 * reported as having as many keys as the limit.
 */
const getApproximateSizeSlow =async (store: Quadstore, db: AbstractLevel<any, any, any>, query: LevelQuery<any, any>, opts: GetOpts): Promise<number> => {
  const { approximateSizeScanLimit } = store;
  // Maximum number of keys we count exactly.
  const max = applyLimit(approximateSizeScanLimit, opts);
  const counter = openKeyCounter(db, query.level, db.keyEncoding('utf8').format);
  try {
    await counter.readUpTo(max);
    return counter.count;
  } finally {
    await counter.close();
  }
};

/**
 * Counts or estimates the keys in the range of `query`, for backends that
 * offer `approximateSize()` (e.g. classic-level). That method reports the
 * size of a range on disk in bytes, not a number of keys, so it is used only
 * to scale a count of the range's first keys:
 *
 * 1. If the range takes up more than `approximateSizeSampleSize` times
 *    `approximateSizeMaxKeyBytes` on disk, it must hold more than
 *    `approximateSizeSampleSize` keys: count its first
 *    `approximateSizeShortSampleSize` keys and scale that count by the
 *    ratio between the size of the whole range and that of those keys. If
 *    the size of those keys is reported as `0`, divide the size of the range
 *    by `approximateSizeMaxKeyBytes` instead. If the range ends first, its
 *    size on disk was stale (e.g. deleted keys not yet compacted) and the
 *    count is exact.
 * 2. Otherwise, count up to `approximateSizeSampleSize` keys. If the range
 *    ends first, the count is exact, `0` included.
 * 3. If it does not, scale the count as in step 1. Since both sizes depend
 *    on the length of the range's keys, the estimate does not.
 * 4. If, in step 3, the backend reports a size of `0` for the range or its
 *    first keys (e.g. data still in LevelDB's memtable), fall back to counting keys up
 *    to `approximateSizeScanLimit`, as `getApproximateSizeSlow()` does.
 *
 * Exact counts never exceed `approximateSizeScanLimit` or `opts.limit`;
 * estimates are capped by `opts.limit` only.
 */
const getApproximateSizeFast =async (store: Quadstore, db: AbstractLevelWithApproximateSize<any, any, any>, query: LevelQuery<any, any>, opts: GetOpts): Promise<number> => {
  const {
    approximateSizeScanLimit,
    approximateSizeSampleSize,
    approximateSizeMaxKeyBytes,
    approximateSizeShortSampleSize,
  } = store;
  const max = applyLimit(approximateSizeScanLimit, opts);
  const keyEncoding = db.keyEncoding('utf8').format;
  const counter = openKeyCounter(db, query.level, keyEncoding);
  const start = query.level.gte ?? query.level.gt;
  const end = query.level.lte ?? query.level.lt;
  try {
    const whole = await db.approximateSize(start, end);
    if (whole > approximateSizeSampleSize * approximateSizeMaxKeyBytes) {
      // The range is clearly larger than the sample size: calibrate the
      // estimate on a short sample rather than reading a full one.
      await counter.readUpTo(approximateSizeShortSampleSize);
      if (counter.ended) {
        // The size on disk was stale (e.g. deleted keys not yet compacted).
        return applyLimit(counter.count, opts);
      }
      // Size on disk of the range, from its start up to the last key read.
      // The last key is in the backend's own format, hence the explicit
      // encoding.
      const prefix = await db.approximateSize(start, counter.last, { keyEncoding });
      const size = prefix > 0
        ? Math.max(approximateSizeSampleSize, Math.round(counter.count * whole / prefix))
        : Math.round(whole / approximateSizeMaxKeyBytes);
      return applyLimit(size, opts);
    }
    await counter.readUpTo(Math.min(approximateSizeSampleSize, max));
    if (counter.ended || counter.count >= max) {
      return counter.count;
    }
    if (whole > 0) {
      // As above.
      const prefix = await db.approximateSize(start, counter.last, { keyEncoding });
      if (prefix > 0) {
        return applyLimit(Math.max(counter.count, Math.round(counter.count * whole / prefix)), opts);
      }
    }
    // The backend cannot estimate the size of this range due to data being in
    // the memtable: count keys up to the scan limit.
    await counter.readUpTo(max);
    return counter.count;
  } finally {
    await counter.close();
  }
};

/**
 * Returns the number of quads matching `pattern`, exact or estimated, as
 * used by `Quadstore.prototype.countQuads()` and by query engines such as
 * Comunica to plan joins. Picks the index that supports the pattern (and
 * `opts.order`, if given), then counts or estimates the keys in that index's
 * range: with `getApproximateSizeFast()` if the backend offers
 * `approximateSize()`, with `getApproximateSizeSlow()` otherwise. The result
 * never exceeds `opts.limit`, if given. Throws if no index supports the
 * pattern.
 */
export const getApproximateSize =async (store: Quadstore, pattern: Pattern, opts: GetOpts): Promise<ApproximateSizeResult> => {
  const { indexes, prefixes, db } = store;
  const query = getLevelQuery(pattern, indexes, prefixes, opts);
  if (query === null) {
    throw new Error(`No index compatible with pattern ${JSON.stringify(pattern)} and options ${JSON.stringify(opts)}`);
  }
  const approximateSize = isAbstractLevelWithApproximateSize(db)
    ? await getApproximateSizeFast(store, db, query, opts)
    : await getApproximateSizeSlow(store, db, query, opts)
  ;
  return { type: ResultType.APPROXIMATE_SIZE, approximateSize };
};
