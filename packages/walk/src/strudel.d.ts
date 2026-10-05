// @strudel/core ships no TypeScript declarations. These cover what the behaviors use, loosely: a pattern chains any
// control (.gain(), .cutoff(), ...), so a behavior's return type is checked but the controls it calls are not.
//
// The pattern type is a global interface, not an export of the module: the walker's program also sees rn-strudel's
// `declare module '@strudel/core';` (everything any), and a type exported from the module doesn't survive the merge.
interface StrudelPattern {
  [control: string]: any;
}

declare module '@strudel/core' {
  export function isPattern(value: unknown): value is StrudelPattern;
  export function stack(...patterns: (StrudelPattern | string | number)[]): StrudelPattern;
  // One pattern per cycle, in turn.
  export function cat(...patterns: (StrudelPattern | string | number)[]): StrudelPattern;
  export function s(...args: unknown[]): StrudelPattern;
  export function sound(...args: unknown[]): StrudelPattern;
  export function note(...args: unknown[]): StrudelPattern;
  export function pure(value: unknown): StrudelPattern;
  // A continuous pattern: fn is called with the time in cycles each time the scheduler queries it.
  export function signal(fn: (t: number) => unknown): StrudelPattern;
  export const silence: StrudelPattern;
  // Not used here, but rn-strudel's sources import them (useWalkPlayback brings them into this package's program), and
  // this declaration hides rn-strudel's catch-all one.
  export const evalScope: any;
  export const evaluate: any;
  export const repl: any;
}

declare module '@strudel/mini' {
  // Makes plain strings parse as mini-notation ("bd sd"); initStrudel() calls it.
  export function miniAllStrings(): void;
}
