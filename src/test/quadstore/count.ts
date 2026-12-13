
import { TestContext } from 'node:test';
import { toStrictlyEqual } from '../utils/expect.js';
import { QuadstoreContext, QuadstoreContextProvider } from '../utils/context.js';
import { randomBytes } from 'node:crypto';
import {
  APPROXIMATE_SIZE_MAX_KEY_BYTES,
  APPROXIMATE_SIZE_SAMPLE_SIZE,
  APPROXIMATE_SIZE_SCAN_LIMIT,
  APPROXIMATE_SIZE_SHORT_SAMPLE_SIZE,
} from '../../get/approximatesize.js';
import { ResultType } from '../../types/index.js';
import { Quadstore } from '../../quadstore.js';

const hasNativeApproximateSize = (ctx: QuadstoreContext): boolean => {
  return typeof (ctx.db as any).approximateSize === 'function';
};

const addQuadsToStore = async (ctx: QuadstoreContext) => {
  const { dataFactory, store } = ctx;
  await store.multiPut([
    dataFactory.quad(dataFactory.namedNode('ex://s'), dataFactory.namedNode('ex://p'), dataFactory.namedNode('ex://o'), dataFactory.namedNode('ex://c')),
    dataFactory.quad(dataFactory.namedNode('ex://s'), dataFactory.namedNode('ex://p2'), dataFactory.namedNode('ex://o2'), dataFactory.namedNode('ex://c2')),
    dataFactory.quad(dataFactory.namedNode('ex://s2'), dataFactory.namedNode('ex://p'), dataFactory.namedNode('ex://o'), dataFactory.namedNode('ex://c')),
    dataFactory.quad(dataFactory.namedNode('ex://s2'), dataFactory.namedNode('ex://p'), dataFactory.namedNode('ex://o2'), dataFactory.namedNode('ex://c')),
    dataFactory.quad(dataFactory.namedNode('ex://s2'), dataFactory.namedNode('ex://p2'), dataFactory.namedNode('ex://o2'), dataFactory.namedNode('ex://c2')),
  ]);
};

/**
 * Flushes the memtable to disk and compacts all keys, so that the backend's
 * `approximateSize()` can see them.
 */
const compact = async (ctx: QuadstoreContext) => {
  await (ctx.db as any).compactRange('\u0000', '￿');
};

/**
 * Adds `count` quads sharing the predicate `ex://<predicate>`, each with a
 * random, incompressible literal of `literalLength` characters as object.
 */
const addLiteralQuads = async (ctx: QuadstoreContext, predicate: string, count: number, literalLength: number) => {
  const { dataFactory, store } = ctx;
  const quads = [];
  for (let i = 0; i < count; i += 1) {
    quads.push(dataFactory.quad(
      dataFactory.namedNode(`ex://${predicate}-s${i}`),
      dataFactory.namedNode(`ex://${predicate}`),
      dataFactory.literal(randomBytes(Math.ceil(literalLength / 2)).toString('hex').slice(0, literalLength)),
    ));
  }
  await store.multiPut(quads);
};

const toBeWithinFactorOf = (actual: number, expected: number, factor: number, message: string) => {
  if (!(actual >= expected / factor && actual <= expected * factor)) {
    throw new Error(`${message}: expected ${actual} to be within ${factor}x of ${expected}`);
  }
};

export const runCountTests = async (t: TestContext, qcp: QuadstoreContextProvider) => {

  await t.test('Quadstore.prototype.countQuads()', async (_t) => {

    await _t.test('should count matching quads exactly', async () => {
      await using ctx = await qcp.getContext();
      const { dataFactory, store } = ctx;
      await addQuadsToStore(ctx);
      toStrictlyEqual(await store.countQuads(), 5);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s')), 2);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s2'), dataFactory.namedNode('ex://p')), 2);
      toStrictlyEqual(await store.countQuads(undefined, undefined, dataFactory.namedNode('ex://o2')), 3);
      toStrictlyEqual(await store.countQuads(undefined, undefined, undefined, dataFactory.namedNode('ex://c2')), 2);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s'), dataFactory.namedNode('ex://p'), dataFactory.namedNode('ex://o'), dataFactory.namedNode('ex://c')), 1);
    });

    await _t.test('should return 0 when no quads match', async () => {
      await using ctx = await qcp.getContext();
      const { dataFactory, store } = ctx;
      await addQuadsToStore(ctx);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://nope')), 0);
    });

    await _t.test('should honour opts.limit', async () => {
      await using ctx = await qcp.getContext();
      const { store } = ctx;
      await addQuadsToStore(ctx);
      const result = await store.getApproximateSize({}, { limit: 3 });
      toStrictlyEqual(result.type, ResultType.APPROXIMATE_SIZE);
      toStrictlyEqual(result.approximateSize, 3);
    });

    await _t.test('should stop counting at APPROXIMATE_SIZE_SCAN_LIMIT', async (__t) => {
      await using ctx = await qcp.getContext();
      if (hasNativeApproximateSize(ctx)) {
        __t.skip('backend estimates sizes natively');
        return;
      }
      const { dataFactory, store } = ctx;
      const quads = [];
      for (let i = 0; i < APPROXIMATE_SIZE_SCAN_LIMIT + 10; i += 1) {
        quads.push(dataFactory.quad(
          dataFactory.namedNode(`ex://s${i}`),
          dataFactory.namedNode('ex://p'),
          dataFactory.namedNode(`ex://o${i}`),
        ));
      }
      await store.multiPut(quads);
      toStrictlyEqual(await store.countQuads(undefined, dataFactory.namedNode('ex://p')), APPROXIMATE_SIZE_SCAN_LIMIT);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s42')), 1);
    });

    await _t.test('should honour opts.approximateSizeScanLimit', async () => {
      await using ctx = await qcp.getContext();
      const { db, dataFactory } = ctx;
      await addQuadsToStore(ctx);
      const capped = new Quadstore({ backend: db, dataFactory, prefixes: ctx.store.prefixes, approximateSizeScanLimit: 3 });
      toStrictlyEqual(capped.approximateSizeScanLimit, 3);
      toStrictlyEqual(await capped.countQuads(), 3);
      toStrictlyEqual(await capped.countQuads(dataFactory.namedNode('ex://s')), 2);
      const unbounded = new Quadstore({ backend: db, dataFactory, prefixes: ctx.store.prefixes, approximateSizeScanLimit: Infinity });
      toStrictlyEqual(await unbounded.countQuads(), 5);
    });

    await _t.test('should default opts.approximateSizeScanLimit to APPROXIMATE_SIZE_SCAN_LIMIT', async () => {
      await using ctx = await qcp.getContext();
      toStrictlyEqual(ctx.store.approximateSizeScanLimit, APPROXIMATE_SIZE_SCAN_LIMIT);
    });

    await _t.test('should reject invalid values of opts.approximateSizeScanLimit', async () => {
      await using ctx = await qcp.getContext();
      const { db, dataFactory } = ctx;
      for (const value of [0, -1, 1.5, NaN, '10' as any]) {
        let thrown = false;
        try {
          new Quadstore({ backend: db, dataFactory, approximateSizeScanLimit: value });
        } catch (err) {
          thrown = true;
        }
        toStrictlyEqual(thrown, true, `expected ${String(value)} to be rejected`);
      }
    });

  });

  await t.test('Quadstore.prototype.countQuads() with native approximateSize()', async (_t) => {

    await _t.test('should count small ranges exactly once on disk, 0 included', async (__t) => {
      await using ctx = await qcp.getContext();
      if (!hasNativeApproximateSize(ctx)) {
        __t.skip('backend does not estimate sizes natively');
        return;
      }
      const { dataFactory, store } = ctx;
      await addQuadsToStore(ctx);
      await addLiteralQuads(ctx, 'description', 64, 300);
      await compact(ctx);
      // All of these ranges are smaller than one LevelDB block.
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s')), 2);
      toStrictlyEqual(await store.countQuads(undefined, dataFactory.namedNode('ex://p')), 3);
      toStrictlyEqual(await store.countQuads(undefined, undefined, dataFactory.namedNode('ex://o2')), 3);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://nope')), 0);
      toStrictlyEqual(await store.countQuads(undefined, dataFactory.namedNode('ex://description')), 64);
    });

    await _t.test('should count quads still in the memtable', async (__t) => {
      await using ctx = await qcp.getContext();
      if (!hasNativeApproximateSize(ctx)) {
        __t.skip('backend does not estimate sizes natively');
        return;
      }
      const { dataFactory, store } = ctx;
      await addLiteralQuads(ctx, 'description', 3_000, 50);
      await addQuadsToStore(ctx);
      toStrictlyEqual(await store.countQuads(undefined, dataFactory.namedNode('ex://description')), 3_000);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s2')), 3);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://description-s42')), 1);
    });

    await _t.test('should estimate large ranges of long keys accurately', async (__t) => {
      await using ctx = await qcp.getContext();
      if (!hasNativeApproximateSize(ctx)) {
        __t.skip('backend does not estimate sizes natively');
        return;
      }
      const { dataFactory, store } = ctx;
      // Large enough on disk to take the short-sample path...
      await addLiteralQuads(ctx, 'description', 5_000, 400);
      // ...while this one is calibrated on a full sample.
      await addLiteralQuads(ctx, 'name', 3_000, 10);
      await compact(ctx);
      const description = await store.countQuads(undefined, dataFactory.namedNode('ex://description'));
      toBeWithinFactorOf(description, 5_000, 1.5, 'long literals');
      const name = await store.countQuads(undefined, dataFactory.namedNode('ex://name'));
      toBeWithinFactorOf(name, 3_000, 1.5, 'short literals');
    });

    await _t.test('should not mistake short nextv() batches for the end of a range', async (__t) => {
      await using ctx = await qcp.getContext();
      if (!hasNativeApproximateSize(ctx)) {
        __t.skip('backend does not estimate sizes natively');
        return;
      }
      const { db, dataFactory, store } = ctx;
      // Keys of about 450 bytes each (below APPROXIMATE_SIZE_MAX_KEY_BYTES)
      // make classic-level, which caps batches at 16 KB, return a few dozen
      // keys per nextv() call, well below the number asked for.
      await addLiteralQuads(ctx, 'small', APPROXIMATE_SIZE_SAMPLE_SIZE - 100, 400);
      await addLiteralQuads(ctx, 'large', APPROXIMATE_SIZE_SAMPLE_SIZE + 500, 400);
      const small = dataFactory.namedNode('ex://small');
      const large = dataFactory.namedNode('ex://large');
      // In the memtable: exact counts.
      toStrictlyEqual(await store.countQuads(undefined, small), APPROXIMATE_SIZE_SAMPLE_SIZE - 100);
      toStrictlyEqual(await store.countQuads(undefined, large), APPROXIMATE_SIZE_SAMPLE_SIZE + 500);
      await compact(ctx);
      toStrictlyEqual(await store.countQuads(undefined, small), APPROXIMATE_SIZE_SAMPLE_SIZE - 100);
      // Short-sample path.
      toBeWithinFactorOf(await store.countQuads(undefined, large), APPROXIMATE_SIZE_SAMPLE_SIZE + 500, 1.5, 'short sample');
      // Full-sample path, by raising the threshold of the short-sample one.
      const fullSample = new Quadstore({ backend: db, dataFactory, prefixes: store.prefixes, approximateSizeMaxKeyBytes: 1_000_000 });
      toBeWithinFactorOf(await fullSample.countQuads(undefined, large), APPROXIMATE_SIZE_SAMPLE_SIZE + 500, 1.5, 'full sample');
    });

    await _t.test('should honour opts.limit for estimated ranges', async (__t) => {
      await using ctx = await qcp.getContext();
      if (!hasNativeApproximateSize(ctx)) {
        __t.skip('backend does not estimate sizes natively');
        return;
      }
      const { dataFactory, store } = ctx;
      await addLiteralQuads(ctx, 'description', 5_000, 400);
      await compact(ctx);
      const pattern = { predicate: dataFactory.namedNode('ex://description') };
      toStrictlyEqual((await store.getApproximateSize(pattern, { limit: 10 })).approximateSize, 10);
      toStrictlyEqual((await store.getApproximateSize(pattern, { limit: 2_000 })).approximateSize, 2_000);
    });

  });

  await t.test('Quadstore estimation options', async (_t) => {

    await _t.test('should default to the exported constants', async () => {
      await using ctx = await qcp.getContext();
      toStrictlyEqual(ctx.store.approximateSizeSampleSize, APPROXIMATE_SIZE_SAMPLE_SIZE);
      toStrictlyEqual(ctx.store.approximateSizeShortSampleSize, APPROXIMATE_SIZE_SHORT_SAMPLE_SIZE);
      toStrictlyEqual(ctx.store.approximateSizeMaxKeyBytes, APPROXIMATE_SIZE_MAX_KEY_BYTES);
    });

    await _t.test('should reject invalid values', async () => {
      await using ctx = await qcp.getContext();
      const { db, dataFactory } = ctx;
      for (const name of ['approximateSizeSampleSize', 'approximateSizeShortSampleSize', 'approximateSizeMaxKeyBytes']) {
        for (const value of [0, -1, 1.5, NaN, Infinity, '10' as any]) {
          let thrown = false;
          try {
            new Quadstore({ backend: db, dataFactory, [name]: value });
          } catch (err) {
            thrown = true;
          }
          toStrictlyEqual(thrown, true, `expected ${name} = ${String(value)} to be rejected`);
        }
      }
    });

  });

};
