// The walk's zones: one behavior file each, registered here by hand (Metro only bundles imports it can see). A zone,
// and each of its points, exists because its file does; the admin can't add or remove them, only place the zone's
// polygon and its points, which it saves in walk-data/zone-data.json. A registered zone with no polygon there doesn't
// play yet.
import ardsleyPark from './ardsley-park';
import fields from './fields';
import type { Behavior } from './types';

export type { Behavior, BehaviorContext, BehaviorSound, Pattern, PointDefinition, PointValue } from './types';

export const BEHAVIORS: readonly Behavior[] = [ardsleyPark, fields];
