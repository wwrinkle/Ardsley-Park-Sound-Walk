// @strudel/* ships no TypeScript declarations at all (pure .mjs). This is a
// throwaway proof-of-life integration test, not production code, so this
// stub just silences TS rather than modeling the real API surface — every
// call site below is deliberately cast through `any`/verified at runtime
// instead of relying on these types for correctness.
declare module '@strudel/core';
declare module '@strudel/mini';
declare module '@strudel/webaudio';
declare module 'superdough';
