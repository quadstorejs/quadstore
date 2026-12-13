
import type { TermName } from '../types/index.js';
import type { AbstractChainedBatchPutOptions, AbstractChainedBatchDelOptions } from 'abstract-level';

export const emptyObject: { [key: string]: any } = {};

export const boundary = '\uDBFF\uDFFF';
export const separator = '\u0000\u0000';

export const termNames: TermName[] = [
  'subject',
  'predicate',
  'object',
  'graph',
];

export const defaultIndexes: TermName[][] = [
  ['subject', 'predicate', 'object', 'graph'],
  ['object', 'graph', 'subject', 'predicate'],
  ['graph', 'subject', 'predicate', 'object'],
  ['subject', 'object', 'predicate', 'graph'],
  ['predicate', 'object', 'graph', 'subject'],
  ['graph', 'predicate', 'object', 'subject'],
];

export const levelPutOpts: AbstractChainedBatchPutOptions<any, any, any> = {
  keyEncoding: 'utf8',
  valueEncoding: 'view',
};

export const levelDelOpts: AbstractChainedBatchDelOptions<any, any> = {
  keyEncoding: 'utf8',
};

export const emptyValue = new Uint8Array(0);

/**
 * Default number of quads written per batch by `putStream()` and
 * `delStream()` (and, through them, by `import()`, `remove()`,
 * `removeMatches()` and `deleteGraph()`). Writing one batch per quad costs a
 * full backend write (e.g. a LevelDB write-ahead log append) per quad.
 */
export const DEFAULT_STREAM_BATCH_SIZE = 100;
