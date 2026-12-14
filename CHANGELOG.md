
# CHANGELOG

## Unreleased

- *[fix]* on backends with an `approximateSize()` method, such as
  `classic-level`, `countQuads()` and `getApproximateSize()` now return a
  number of quads rather than LevelDB's estimate of the range's size on disk
  in bytes. Ranges of fewer than 1000 keys get an exact count, `0` included,
  even when smaller than one LevelDB block or still in the memtable; larger
  ranges are estimated by calibrating the size on disk of the range against
  that of its first keys. On WatDiv (scale 10), estimates went from a median
  error of 17x (up to 179x) to 1.0x (up to 1.4x), and Comunica picks join
  types and orders accordingly: the geometric mean of query times dropped
  from 24.9 to 14.8 ms, with some queries up to 12x faster.
- *[new]* `getApproximateSize()` now honours `opts.limit` on every backend.
- *[new]* added the `approximateSizeSampleSize` (default `1000`),
  `approximateSizeShortSampleSize` (default `100`) and
  `approximateSizeMaxKeyBytes` (default `512`) constructor options, which tune
  the estimates above.
- *[new]* `putStream()` and `delStream()` now write 100 quads per batch by
  default, rather than one, unless `opts.batchSize` says otherwise. This also
  applies to `import()`, `remove()`, `removeMatches()` and `deleteGraph()`,
  which go through them. With `classic-level` these methods are 2.5-3.5x
  faster on Node.js, Bun and Deno.
- *[internal]* results that need sorting because no index matches the
  requested order are now sorted in a single pass once buffered, rather than
  kept sorted as they arrive, making such queries 1.06-1.4x faster. Quads with
  equal sort keys are now returned in index order. `js-sorted-set` is no
  longer a dependency.
- *[docs]* documented the `batchSize` option of `putStream()` and
  `delStream()`.
- *[internal]* the test suite now also runs on Bun and Deno, via the new
  `test:bun` and `test:deno` npm scripts.

## 16.0.2

- *[fix]* `countQuads()` and `getApproximateSize()` no longer return
  `Infinity` for every pattern on backends that lack an `approximateSize()`
  method, such as `memory-level` and `browser-level`. They now count the
  matching keys up to a limit, so that query engines such as Comunica can tell
  selective patterns from unselective ones and pick better join orders.
  Patterns matching fewer quads than the limit get an exact count, `0`
  included. Backends with `approximateSize()`, such as `classic-level`, are
  unaffected.
- *[new]* added the `approximateSizeScanLimit` constructor option (default
  `10000`), which sets the limit above. It must be a positive integer, or
  `Infinity` for exact counts.
- *[fix]* on backends without `approximateSize()`, `countQuads()` and
  `getApproximateSize()` now throw for patterns that no index supports, as
  they already did on other backends, instead of returning `Infinity`.

## 16.0.0

Version 16.0.0 mostly focuses on breaking changes related to improving the
serialization format for more accurate range queries. For more information
see PR https://github.com/quadstorejs/quadstore/pull/194 .

- **[breaking]** changed the serialization format of keys: each term is now
  prefixed by its type. Keys of all quads change, including those with
  RDF 1.2 triple terms and directional language-tagged literals introduced in
  15.5.0. Databases written by earlier versions cannot be read and must be
  re-imported.
- **[breaking]** `xsd:dateTime` literals without a timezone are now
  interpreted as UTC rather than in the local timezone of the host, so their
  ordering no longer depends on where quads are written or queried.
- *[fix]* range queries with an open end no longer return terms of other
  types (e.g. IRIs, strings, or `xsd:dateTime` literals when ranging over
  numbers), and closed ranges no longer return non-numeric terms whose values
  fall between the encoded bounds.
- *[new]* range queries whose bounds are of incompatible types (e.g. a numeric
  lower bound and a string upper bound) now throw.
- *[new]* ordering by a term now groups terms by type.

## 15.5.0

- *[new]* added support for RDF 1.2 triple terms and language-tagged literals
  with directional base.   
  (https://github.com/quadstorejs/quadstore/issues/186)   
  (https://github.com/quadstorejs/quadstore/pull/192)   
- *[fix]* fixed ordering of floating-point serializations
  (https://github.com/quadstorejs/quadstore/issues/191)   
  (https://github.com/quadstorejs/quadstore/pull/193)

## 15.3.0

- *[new]* added support for (de)serializing NaN literals (`xsd:float`,
  `xsd:double` but really any numeric type that can't be parsed into an
  actual number).   
  (https://github.com/quadstorejs/quadstore/issues/176)    
  (https://github.com/quadstorejs/quadstore/pull/177)

## 15.2.0

- *[internal]* reduced duplication, looping and unnecessary allocations when
  reading from `AbstractIterator`.   
  (https://github.com/quadstorejs/quadstore/pull/175)

## 15.1.0

- *[internal]* updates to [abstract-level@3.x][15_1_0_1]

[15_1_0_1]: https://github.com/Level/abstract-level/blob/main/CHANGELOG.md#310---2025-04-12

## 15.0.0

- **[breaking]** drops CommonJS build, becoming an ESM-only package.

## 14.0.0

- **[breaking]** updates to [abstract-level@2.x][14_1], drops support for the
  [`@nxtedition/rocksdb`][14_2] backend   
  (https://github.com/quadstorejs/quadstore/issues/168)

[14_1]: https://github.com/Level/abstract-level/blob/main/UPGRADING.md#200
[14_2]: https://www.npmjs.com/package/@nxtedition/rocksdb

## 13.0.0

- **[breaking]** switches to using radix 36 rather than radix 10 to encode
  the lengths of terms and quads in support of much longer literal terms.   
  (https://github.com/quadstorejs/quadstore/pull/166)   
  (https://github.com/quadstorejs/quadstore/issues/158)  
- *[internal]* adds [`@nxtedition/rocksdb`](https://www.npmjs.com/package/@nxtedition/rocksdb)
  to the list of backends covered by the test suite   
  (https://github.com/quadstorejs/quadstore/issues/164)

## 12.1.0

- *[fix]* fixes broken literal equality and matching   
  (https://github.com/quadstorejs/quadstore/pull/161)   
  (https://github.com/quadstorejs/quadstore/issues/160)   
  Thanks [@Peeja](https://github.com/Peeja)!

## 12.0.2

- *[internal]* updated dependencies to latest versions

## 12.0.0

- **[breaking]** uses a simpler and faster (de)serialization technique
  that operates solely on keys, with no need for values   
  (https://github.com/quadstorejs/quadstore/issues/157)
- *[internal]* avoids repeated serializations of the same term   
  (https://github.com/quadstorejs/quadstore/issues/156)
- *[internal]* updated dependencies to latest versions

## 11.0.7

- *[internal]* updated dependencies to latest versions

## 11.0.5

- *[internal]* ported test suite to TypeScript and made it run both
  server-side (`mocha` using the `MemoryLevel` and `ClassicLevel`
  backends) and browser-side (`mocha` within a webpage loaded via
  `puppeteer` using the `MemoryLevel` and `BrowserLevel` backends)   
  (https://github.com/quadstorejs/quadstore/issues/150)

## 11.0.3

- *[fix]* fixes breaking serialization of terms that serialize to strings
  longer than 127 chars      
  (https://github.com/quadstorejs/quadstore/issues/152)
- *[internal]* replaces `asynciterator`'s `TransformIterator` with `wrap()`    
  following upstream performance work   
  (https://github.com/RubenVerborgh/AsyncIterator/issues/44)

## 11.0.0

- **[breaking]** upgraded to the new generation of `*-level` packages   
  (https://github.com/Level/community#how-do-i-upgrade-to-abstract-level)
- **[breaking]** uses `Uint16Array` instead of `Buffer` for value
  (de)serialization
- *[new]* adds support for ES modules through separate CJS and ESM builds   
  (https://github.com/quadstorejs/quadstore/issues/138)
- *[new]* adds support for Deno   
  (https://github.com/quadstorejs/quadstore/issues/139)
- *[internal]* moves performance tests to dedicated repository   
  (https://github.com/quadstorejs/quadstore-perf)
- *[internal]* upgrades to newer versions of `asynciterator` where
  we've done a lot of work on optimizing synchronous transforms
  (https://github.com/RubenVerborgh/AsyncIterator/issues/44#issuecomment-1201438495)

## 10.0.0

- **[breaking]** drops all SPARQL-related features in favor of
  `quadstore-comunica`, for greater separation of concerns
- **[breaking]** stops shipping `rdf-data-factory` as the default
  implementation of RDF/JS's `DataFactory` interface
- *[fix]* throws when `backend` is not an instance of `AbstractLevelDOWN`    
  (https://github.com/quadstorejs/quadstore/issues/140)
- *[fix]* lands upstream fix to variable selection in SPARQL OPTIONAL clauses   
  (https://github.com/quadstorejs/quadstore/issues/142)
- *[internal]* replaces `immutable` and `decimal.js` with smaller
  alternatives in `quadstore-comunica`, dropping ~60 kB from the 
  final bundle size     
  (https://github.com/quadstorejs/quadstore/issues/143)
- *[docs]* adds basic example to `README`     
  (https://github.com/quadstorejs/quadstore/issues/145)

## 9.1.0

- *[fix]* fixes missing dependencies used for type declarations   
  (https://github.com/quadstorejs/quadstore/issues/136)

## 9.0.0

- **[breaking]** removes support for DEFAULT vs. UNION default graph modes
- *[fix]* fixes breaking blank node correlations     
  (https://github.com/quadstorejs/quadstore/issues/134)
- *[fix]* fixes repeated calls to `AbstractIterator#end()`   
- *[internal]* fixes duplicated typings for the comunica engine
  (https://github.com/quadstorejs/quadstore/issues/129)
- *[internal]* offloads SPARQL UPDATE queries to Comunica
- *[internal]* brings SPARQL spec compliance tests close to 100% passing

## 8.0.0

- **[breaking]** deep revision of the serialization mechanism to remove 
  duplicated quad serializations across indexes
- **[breaking]** removes support for custom `separator` and `boundary`
- **[breaking]** an instance of Comunica's `ActorInitSparql` must now be passed
  to the `Quadstore` constructor via the `opts` argument, adding support for 
  Comunica configurations other than `quadstore-comunica`  
  (https://github.com/quadstorejs/quadstore/issues/122)
- *[fix]* fixes deep equality checks for literal terms in tests
- *[fix]* re-enables the symmetric join actor in Comunica  
  (https://github.com/joachimvh/asyncjoin/issues/7)
- *[internal]* takes comparators out of the Quadstore class

## v7.3.1

- *[fix]* fixes broken `JOIN` SPARQL queries when `approximateSize()` rounds to 0  
  (https://github.com/quadstorejs/quadstore/pull/127)
- *[fix]* fixes broken SPARQL queries due to Comunica operating in generalized
  RDF mode which can lead to literals being passed as the `subject` arg to
  `match()`  
  (https://github.com/quadstorejs/quadstore/pull/127)

## v7.3.0

- *[new]* quad scoping support via `initScope()`, `loadScope()`,
  `deleteScope()` and `deleteAllScopes()` methods   
  (https://github.com/quadstorejs/quadstore/issues/124)
- *[new]* added [`rocksdb`](https://github.com/level/rocksdb) to the list of
  tested backends

## v7.2.1

- *[fix]* fixes broken browser builds due to naming collisions between nested
  webpack bundles  
  (https://github.com/quadstorejs/quadstore-comunica/blob/5cfc803cb0864f089b07d3cf9850c0e377373e58/README.md#build)

## v7.2.0

- *[fix]* fixes race condition within the `AsyncIterator` wrapper around `AbstractLevelIterator`  
  (https://github.com/quadstorejs/quadstore/pull/125)
- *[internal]* updates to `quadstore-comunica@0.2.0` (non-minified bundle)
- *[internal]* updates third-party dependencies to their latest versions

## v7.1.1

- *[fix]* fixes unsupported `DESCRIBE` SPARQL queries
- *[fix]* fixes unsupported `ORDER BY` SPARQL expressions

## v7.1.0

- *[new]* `preWrite` hook to support atomic writes of quads plus custom
  key-value pairs  
  (https://github.com/quadstorejs/quadstore/pull/120)
- *[fix]* prefix-based compaction/expansion of literal datatype IRIs  
  (https://github.com/quadstorejs/quadstore/issues/118)
- *[fix]* quadstore can now be bundles using browserify without the
  `ignoreMissing` configuration param  
  (https://github.com/quadstorejs/quadstore/issues/117)
- *[fix]* dropped indirect dev dependency on `@comunica/actor-init-sparql`  
  (https://github.com/quadstorejs/quadstore/issues/116)

## v7.0.1

- *[new]* added support for range queries
- *[new]* added support for user-defined indexes
- *[new]* added support for SPARQL queries via
  [quadstore-comunica](https://github.com/quadstorejs/quadstore-comunica)
- **[breaking]** moved to using `master` as the development branch
- **[breaking]** dropped support for matching terms in `del()` and `patch()`
  methods
- **[breaking]** refactored `del()`, `put()` and `patch()` into single-quad and
  multi-quad variants (`multiDel()`, `multiPut()`, `multiPatch()`)
- **[breaking]** refactored all APIs to return results wrapped in results objects
- **[breaking]** refactored all streaming APIs to use `AsyncIterator` and
  asynchronous entrypoints with the exception of `RDF/JS` methods
- **[breaking]** dropped support for the non-RDF API
- **[breaking]** dropped support for previous implementation of custom indexes
- **[breaking]** dropped support for callbacks
- **[breaking]** refactored constructors to only use a single `opts` argument,
  passing the leveldb backend instance via the `opts.backend` property
- **[breaking]** dropped support for the `ready` event, replaced by the
  `.open()` and `.close()` methods
- *[internal]* dropped a few dependencies by pulling in the relevant code
- *[internal]* added index-specific test suites
- *[internal]* refactored folder structure
- *[internal]* ported the whole project to Typescript

## v6.0.1

- **[breaking]** drops pre-assembled browser bundle.
- *[internal]* adds node.js 12 to Travis config.

## v5.2.0

- *[internal]* updates outdated dependencies.

## v5.1.0

- *[internal]* switches to `readable-stream` module as a substitute for the
  native `stream` module.

## v5.0.2

- **[breaking]** extracts sparql and http support into separate packages

## v4.0.1

- **[breaking]** updates leveldown, levelup
- **[breaking]** changes the way `LevelDB`'s backends are passed to constructors
- **[breaking]** makes `.sparql()` method `async`
- *[internal]* updates `N3` to RDF/JS version
- *[internal]* switches to the `@comunica-/actor-init-sparql-rdfjs` SPARQL engine
- *[internal]* consolidates dependencies

## v3.0.0

- deprecates `.query()`
- adds support for SPARQL
- adds HTTP API w/ LDF endpoint
- improves test suite

## v2.1.1

- new, (hopefully) cleaner API
  - `getStream()`, `putStream()` and `delStream()` methods
  - `query.get()`, `query().del()` methods
- less code duplication
- `master` branch now tracking NPM
- work now happening in `devel` branch

## v1.0.0

- default `contextKey` value changed from `context` to `graph`

## v0.2.1

- replaces AsyncIterator instances w/ native stream.(Readable|Writable) instances
