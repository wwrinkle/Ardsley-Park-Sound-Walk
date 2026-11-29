import type { BehaviorSound } from '../behaviors/types';

// A zone that plays nothing yet: no audio nodes to make or dispose.
export const silent: BehaviorSound = () => ({ dispose: () => {} });
