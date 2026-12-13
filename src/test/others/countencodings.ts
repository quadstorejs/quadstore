
import { TestContext } from 'node:test';
import { MemoryLevel } from 'memory-level';
import { DataFactory } from 'rdf-data-factory';
import { Quadstore } from '../../quadstore.js';
import * as xsd from '../../serialization/xsd.js';
import { toStrictlyEqual } from '../utils/expect.js';
import type { Pattern } from '../../types/index.js';

export const runCountEncodingsTests = async (t: TestContext) => {

  await t.test('Quadstore.prototype.getApproximateSize() across store encodings', async (_t) => {

    // memory-level's 'utf8' store encoding is left out as it cannot hold the
    // 'view'-encoded values that quadstore writes.
    for (const storeEncoding of ['buffer', 'view'] as const) {

      await _t.test(`should count exactly with memory-level storeEncoding "${storeEncoding}"`, async () => {
        const df = new DataFactory();
        const store = new Quadstore({ backend: new MemoryLevel({ storeEncoding }), dataFactory: df });
        await store.open();
        try {
          const quads = [];
          for (let i = 0; i < 50; i += 1) {
            // Non-ASCII terms make sure range bounds and keys are encoded consistently.
            quads.push(df.quad(df.namedNode(`ex://città/${i % 5}`), df.namedNode('ex://p€'), df.literal(`${i}`, df.namedNode(xsd.integer))));
            quads.push(df.quad(df.namedNode(`ex://città/${i % 5}`), df.namedNode('ex://name'), df.literal(`名前 ${i} 😀`)));
          }
          await store.multiPut(quads);
          const patterns: Pattern[] = [
            {},
            { subject: df.namedNode('ex://città/3') },
            { predicate: df.namedNode('ex://p€') },
            { subject: df.namedNode('ex://città/3'), predicate: df.namedNode('ex://name') },
            { object: df.literal('名前 7 😀') },
            { predicate: df.namedNode('ex://p€'), object: { termType: 'Range', gte: df.literal('10', df.namedNode(xsd.integer)), lt: df.literal('20', df.namedNode(xsd.integer)) } },
            { subject: df.namedNode('ex://nope') },
          ];
          for (const pattern of patterns) {
            const { items } = await store.get(pattern);
            const { approximateSize } = await store.getApproximateSize(pattern);
            toStrictlyEqual(approximateSize, items.length, `mismatched count for ${JSON.stringify(pattern)}`);
          }
        } finally {
          await store.close();
        }
      });

    }

  });

};
