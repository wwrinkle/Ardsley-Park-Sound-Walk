// What each behavior plays, one file per behavior. The names and params are in the registry
// (packages/core/src/behaviors.ts); typing this as a Record over its names makes a behavior without a sound a type
// error. Metro only bundles imports it can see, so a new behavior file is imported here by hand.
import type { BehaviorName } from '@sound-walk/core';
import droneSwell from './droneSwell';
import testBeat from './testBeat';
import type { BehaviorSound } from './types';

export type { BehaviorContext, BehaviorSound, Pattern } from './types';

export const BEHAVIOR_SOUNDS: Record<BehaviorName, BehaviorSound> = { droneSwell, testBeat };
