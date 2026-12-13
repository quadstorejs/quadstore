import { AsyncIterator } from 'asynciterator';

/**
 * Buffers all items emitted from `source` and sorts them according to
 * `compare`. Items are collected into an array and sorted once the source
 * ends, which is considerably faster than keeping them sorted as they arrive.
 * As the sort is stable, items that compare as equal are emitted in the order
 * in which the source emitted them.
 */
export class SortingIterator<In, Int, Out> extends AsyncIterator<Out> {

  /**
   *
   * @param source
   * @param compare
   * @param digest
   * @param emit
   */
  public constructor(
    source: AsyncIterator<In>,
    compare: (left: Int, right: Int) => number,
    digest: (item: In) => Int,
    emit: (item: Int) => Out,
  ) {

    super();

    let sorted: (Int | undefined)[] | null = null;
    let index = 0;

    const startBuffering = () => {
      const buffer: Int[] = [];
      const cleanup = () => {
        source.removeListener('data', onData);
        source.removeListener('error', onError);
        source.removeListener('end', onEnd);
        source.destroy();
      };
      const onData = (item: In) => {
        buffer.push(digest(item));
      };
      const onError = (err: Error) => {
        cleanup();
        this.emit('error', err);
      };
      const onEnd = () => {
        cleanup();
        sorted = buffer.sort(compare);
        this.readable = true;
      };
      source.on('data', onData);
      source.on('error', onError);
      source.on('end', onEnd);
    };

    this.read = (): Out | null => {
      if (sorted !== null) {
        if (index >= sorted.length) {
          this.close();
          return null;
        }
        const value = sorted[index] as Int;
        // Release each item as it is emitted so that it can be collected
        // while the rest of the buffer is still being consumed.
        sorted[index] = undefined;
        index += 1;
        return emit(value);
      }
      this.readable = false;
      return null;
    };

    queueMicrotask(startBuffering);

  }

}
