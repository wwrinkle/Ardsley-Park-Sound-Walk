// The walk's zones: one behavior file each, registered here by hand (Metro only bundles imports it can see). A zone,
// and each of its points, exists because its file does; the admin can't add or remove them, only place the zone's
// polygon and its points, which it saves in walk-data/zone-data.json. A registered zone with no polygon there doesn't
// play yet. In drawing order: the park first, the zones inside it after.
//
// rn-strudel/language comes first: tonal's methods (.scale) and strings as mini-notation (s('brown*16') is sixteen
// events). A behavior may build its patterns as its module loads, which can be before initStrudel() runs (and is, in
// the tests), and a pattern takes its strings as it's built.
import 'rn-strudel/language';
import ardsleyPark from './ardsley-park';
import aroundPlayground from './around-playground';
import baseballField from './baseball-field';
import basketballCourt from './basketball-court';
import benches from './benches';
import hockeyRink from './hockey-rink';
import interFieldEast from './inter-field-east';
import interFieldWest from './inter-field-west';
import library from './library';
import playground from './playground';
import shade from './shade';
import soccerField from './soccer-field';
import softballField from './softball-field';
import tennisCourts from './tennis-courts';
import type { Behavior } from './types';
import walkingTrack from './walking-track';
import woods from './woods';

export type { Behavior, BehaviorContext, BehaviorSound, Pattern, PointDefinition, PointValue } from './types';

export const BEHAVIORS: readonly Behavior[] = [
  ardsleyPark,
  woods,
  shade,
  benches,
  walkingTrack,
  baseballField,
  softballField,
  soccerField,
  interFieldEast,
  interFieldWest,
  basketballCourt,
  hockeyRink,
  tennisCourts,
  playground,
  aroundPlayground,
  library,
];
