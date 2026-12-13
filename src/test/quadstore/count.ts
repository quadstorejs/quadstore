
import { TestContext } from 'node:test';
import { toStrictlyEqual } from '../utils/expect.js';
import { QuadstoreContext, QuadstoreContextProvider } from '../utils/context.js';
import { APPROXIMATE_SIZE_SCAN_LIMIT } from '../../get/index.js';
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

export const runCountTests = async (t: TestContext, qcp: QuadstoreContextProvider) => {

  await t.test('Quadstore.prototype.countQuads() without native approximateSize()', async (_t) => {

    await _t.test('should count matching quads exactly', async (__t) => {
      await using ctx = await qcp.getContext();
      if (hasNativeApproximateSize(ctx)) {
        __t.skip('backend estimates sizes natively');
        return;
      }
      const { dataFactory, store } = ctx;
      await addQuadsToStore(ctx);
      toStrictlyEqual(await store.countQuads(), 5);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s')), 2);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s2'), dataFactory.namedNode('ex://p')), 2);
      toStrictlyEqual(await store.countQuads(undefined, undefined, dataFactory.namedNode('ex://o2')), 3);
      toStrictlyEqual(await store.countQuads(undefined, undefined, undefined, dataFactory.namedNode('ex://c2')), 2);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://s'), dataFactory.namedNode('ex://p'), dataFactory.namedNode('ex://o'), dataFactory.namedNode('ex://c')), 1);
    });

    await _t.test('should return 0 when no quads match', async (__t) => {
      await using ctx = await qcp.getContext();
      if (hasNativeApproximateSize(ctx)) {
        __t.skip('backend estimates sizes natively');
        return;
      }
      const { dataFactory, store } = ctx;
      await addQuadsToStore(ctx);
      toStrictlyEqual(await store.countQuads(dataFactory.namedNode('ex://nope')), 0);
    });

    await _t.test('should honour opts.limit', async (__t) => {
      await using ctx = await qcp.getContext();
      if (hasNativeApproximateSize(ctx)) {
        __t.skip('backend estimates sizes natively');
        return;
      }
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

    await _t.test('should honour opts.approximateSizeScanLimit', async (__t) => {
      await using ctx = await qcp.getContext();
      if (hasNativeApproximateSize(ctx)) {
        __t.skip('backend estimates sizes natively');
        return;
      }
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

};
