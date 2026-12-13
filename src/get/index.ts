
import type { Quadstore } from '../quadstore.js';
import type { AsyncIterator } from 'asynciterator';
import type {
  ApproximateSizeResult,
  GetOpts,
  InternalIndex,
  Pattern,
  Prefixes,
  Quad,
  QuadStreamResultWithInternals,
  TermName,
} from '../types/index.js';
import type { AbstractIteratorOptions } from 'abstract-level';

import { isPromise } from 'asynciterator';
import { ResultType, LevelQuery } from '../types/index.js';
import { arrStartsWith } from '../utils/stuff.js';
import { emptyObject, separator } from '../utils/constants.js';
import {quadReader, twoStepsQuadWriter, writePattern} from '../serialization/index.js';
import { SortingIterator } from './sortingiterator.js';
import { AbstractLevel } from 'abstract-level';
import { LevelIterator } from './leveliterator.js';

const SORTING_KEY = Symbol();

interface SortableQuad extends Quad {
  [SORTING_KEY]: string;
}

const compareSortableQuads = (left: SortableQuad, right: SortableQuad) => {
  const l = left[SORTING_KEY];
  const r = right[SORTING_KEY];
  return l < r ? -1 : (l > r ? 1 : 0);
};

const compareSortableQuadsReverse = (left: SortableQuad, right: SortableQuad) => {
  return compareSortableQuads(right, left);
};

const emitSortableQuad = (item: SortableQuad): Quad => item;

const getLevelQueryForIndex = (pattern: Pattern, index: InternalIndex, prefixes: Prefixes, opts: GetOpts): LevelQuery<any, any>|null => {
  const indexQuery = writePattern(pattern, index, prefixes);
  if (indexQuery === null) {
    return null;
  }
  const levelOpts: AbstractIteratorOptions<any, any> = {
    [indexQuery.gte ? 'gte' : 'gt']: indexQuery.gt,
    [indexQuery.lte ? 'lte' : 'lt']: indexQuery.lt,
    keys: true,
    values: false,
    keyEncoding: 'utf8',
  };
  if (typeof opts.limit === 'number') {
    levelOpts.limit = opts.limit;
  }
  if (typeof opts.reverse === 'boolean') {
    levelOpts.reverse = opts.reverse;
  }
  return { level: levelOpts, order: indexQuery.order, index: indexQuery.index };
};

const getLevelQuery = (pattern: Pattern, indexes: InternalIndex[], prefixes: Prefixes, opts: GetOpts): LevelQuery<any, any>|null => {
  for (let i = 0, index; i < indexes.length; i += 1) {
    index = indexes[i];
    const levelQuery = getLevelQueryForIndex(pattern, index, prefixes, opts);
    if (levelQuery !== null && (!opts.order || arrStartsWith(levelQuery.order, opts.order))) {
      return levelQuery;
    }
  }
  return null;
};

export const getStream = async (store: Quadstore, pattern: Pattern, opts: GetOpts): Promise<QuadStreamResultWithInternals> => {
  const { dataFactory, prefixes, indexes } = store;

  const levelQueryFull = getLevelQuery(pattern, indexes, prefixes, opts);

  if (levelQueryFull !== null) {
    const { index, level, order } = levelQueryFull;
    let iterator: AsyncIterator<Quad> = new LevelIterator(
      store.db.iterator(level), 
      ([key]) => quadReader.read(key, index.prefix.length, index.terms, dataFactory, prefixes),
      opts.maxBufferSize, 
    );
    return { type: ResultType.QUADS, order, iterator, index: index.terms, resorted: false };
  }

  const levelQueryNoOpts = getLevelQuery(pattern, indexes, prefixes, emptyObject);

  if (levelQueryNoOpts !== null) {
    const { index, level, order } = levelQueryNoOpts;
    let iterator: AsyncIterator<Quad> = new LevelIterator(
      store.db.iterator(level),
      ([key]) => quadReader.read(key, index.prefix.length, index.terms, dataFactory, prefixes),
      opts.maxBufferSize,
    );
    if (typeof opts.order !== 'undefined' && !arrStartsWith(opts.order, order)) {
      const digest = (item: Quad): SortableQuad => {
        (item as SortableQuad)[SORTING_KEY] = twoStepsQuadWriter.ingest(item, prefixes).write('', <TermName[]>opts.order) + separator;
        return (item as SortableQuad);
      };
      const compare = opts.reverse === true ? compareSortableQuadsReverse : compareSortableQuads;
      iterator = new SortingIterator<Quad, SortableQuad, Quad>(iterator, compare, digest, emitSortableQuad);
      if (typeof opts.limit !== 'undefined') {
        const onEndOrError = function (this: AsyncIterator<any>) {
          this.removeListener('end', onEndOrError);
          this.removeListener('error', onEndOrError);
          this.destroy();
        };
        iterator = iterator.take(opts.limit)
          .on('end', onEndOrError)
          .on('error', onEndOrError);
      }
    }
    return {type: ResultType.QUADS, order: opts.order || order, iterator, index: index.terms, resorted: true };
  }

  throw new Error(`No index compatible with pattern ${JSON.stringify(pattern)} and options ${JSON.stringify(opts)}`);
};

interface AbstractLevelWithApproxSize extends AbstractLevel<any,  any, any> {
  approximateSize: (start: string, end: string) => Promise<number>;
}

/**
 * Default maximum number of keys that `getApproximateSize()` scans when the
 * backend does not offer an `approximateSize()` method of its own. Patterns
 * matching fewer keys than this get an exact count; all others are reported
 * as having this many matches. Configurable per store through the
 * `approximateSizeScanLimit` constructor option.
 */
export const APPROXIMATE_SIZE_SCAN_LIMIT = 10_000;

const KEYS_SCAN_BATCH_SIZE = 1_000;

/**
 * Counts the keys within the range of the given level query, stopping once
 * `max` keys have been counted.
 */
const countKeysUpTo = async (store: Quadstore, level: AbstractIteratorOptions<any, any>, max: number): Promise<number> => {
  // Keys are only counted, never read, so we ask for them in the format the
  // backend stores them in (e.g. `buffer` for memory-level's default store
  // encoding), sparing the backend from decoding each key into a string.
  // Range bounds are still given as strings and get encoded to that format
  // as UTF-8, matching how quadstore writes keys. We don't use an iterator
  // with both `keys` and `values` set to `false`: abstract-level does not
  // define what such an iterator yields, and classic-level yields nothing.
  const keyEncoding = store.db.keyEncoding('utf8').format;
  const iterator = store.db.keys({ ...level, keyEncoding, limit: max });
  let count = 0;
  try {
    let batch: any[];
    do {
      batch = await iterator.nextv(Math.min(KEYS_SCAN_BATCH_SIZE, max - count));
      count += batch.length;
    } while (batch.length > 0 && count < max);
  } finally {
    await iterator.close();
  }
  return count;
};

export const getApproximateSize = async (store: Quadstore, pattern: Pattern, opts: GetOpts): Promise<ApproximateSizeResult> => {
  const { indexes, prefixes } = store;
  const levelQuery = getLevelQuery(pattern, indexes, prefixes, opts);
  if (levelQuery === null) {
    throw new Error(`No index compatible with pattern ${JSON.stringify(pattern)} and options ${JSON.stringify(opts)}`);
  }
  const { level } = levelQuery;
  if (!(store.db as AbstractLevelWithApproxSize).approximateSize) {
    // Backends such as memory-level and browser-level cannot estimate the
    // size of a range. Rather than reporting every pattern as infinitely
    // large, which leaves query engines unable to tell selective patterns
    // from unselective ones, count matching keys up to a fixed limit.
    const { approximateSizeScanLimit } = store;
    const max = typeof opts.limit === 'number'
      ? Math.min(opts.limit, approximateSizeScanLimit)
      : approximateSizeScanLimit;
    return {
      type: ResultType.APPROXIMATE_SIZE,
      approximateSize: await countKeysUpTo(store, level, max),
    };
  }
  const start = level.gte || level.gt;
  const end = level.lte || level.lt;
  const approximateSize = await (store.db as AbstractLevelWithApproxSize).approximateSize(start, end);
  return {
    type: ResultType.APPROXIMATE_SIZE,
    approximateSize: Math.max(1, approximateSize),
  };
};
