// Public API of the MACHINE EPSILON engine. See API.md.
export * as fp from './fp.js';
export { Real, MachineFault } from './fp.js';
export { parse, analyze, tokenize, countStatements, finalReturn, LangError, BUILTINS, KEYWORDS, RESERVED, INT_LIMIT } from './lang.js';
export { VM, prepareProgram, Buffer, View, Frame, describeValue, viewsOverlap, viewPlain, DEFAULT_STEP_CAP, DEFAULT_CYCLE_CAP, MAX_DEPTH, IMMEDIATE_STEP_CAP } from './vm.js';
export { JobSession, DeckRun, RunController, Verify, MemArray, runJob, validateJob, memoryDecls, signature, jobExports, jobReference, libraryEntries, libraryListing, settleError } from './runner.js';
export * as ref from './ref.js';
export { makeRng } from './ref.js';
export { Store } from './store.js';
export { frozenCopy, thinRows, deckAllowance } from './platform.js';
export { validateViews, checkViewData, resolveTrace, VIEW_KINDS } from './views.js';
