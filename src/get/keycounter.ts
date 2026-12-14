
import type { AbstractIteratorOptions, AbstractLevel } from 'abstract-level';

const KEYS_SCAN_BATCH_SIZE = 1_000;

/**
 * Wraps a key iterator to count keys and remember the last key read.
 */
export class KeyCounter {

  readonly #iterator: any;
  count: number = 0;
  last: any = undefined;
  ended: boolean = false;

  constructor(iterator: any) {
    this.#iterator = iterator;
  }

  /**
   * Reads keys until `target` keys have been read in total or the range
   * ends. `nextv(n)` may return fewer than `n` keys even when more exist
   * (classic-level caps each batch in bytes), so only an empty batch
   * signals the end of the range.
   */
  async readUpTo(target: number): Promise<void> {
    while (!this.ended && this.count < target) {
      const batch: any[] = await this.#iterator.nextv(Math.min(KEYS_SCAN_BATCH_SIZE, target - this.count));
      if (batch.length === 0) {
        this.ended = true;
      } else {
        this.count += batch.length;
        this.last = batch[batch.length - 1];
      }
    }
  }

  close(): Promise<void> {
    return this.#iterator.close();
  }

}

/**
 * Opens a `KeyCounter` over the range of the given level query, reading
 * forward from its start. Keys are yielded in `keyEncoding`, which should be
 * the backend's own format (see below).
 *
 * Keys are only counted, never decoded, so they are read in the format the
 * backend stores them in (e.g. `buffer` for memory-level's default store
 * encoding), sparing the backend from decoding each key into a string. Range
 * bounds are still given as strings and get encoded to that format as UTF-8,
 * matching how quadstore writes keys. We don't use an iterator with both
 * `keys` and `values` set to `false`: abstract-level does not define what
 * such an iterator yields, and classic-level yields nothing. `limit` and
 * `reverse` are dropped: callers apply limits themselves, and estimates
 * measure the size on disk of the part read from the start of the range.
 */
export const openKeyCounter = (
  db: AbstractLevel<any, any, any>,
  level: AbstractIteratorOptions<any, any>,
  keyEncoding: string,
): KeyCounter => {
  return new KeyCounter(db.keys({
    ...level,
    limit: undefined,
    reverse: undefined,
    keyEncoding,
  }));
};
