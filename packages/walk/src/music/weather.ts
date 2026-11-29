import { getRangeIndex } from './range';

// Which temperature slot `temp` (°C) falls in, from 0 to segments - 1 (getRangeIndex): slot 0 is everything below
// minDefinedTemp, the last everything from maxDefinedTemp up, and the slots between split that range evenly. The
// defaults give 5-degree slots from -20 to 40: [-Infinity, -20), [-20, -15), ..., [35, 40), [40, Infinity).
export const getTempIndex = (temp: number, segments = 14, minDefinedTemp = -20, maxDefinedTemp = 40): number =>
  getRangeIndex(temp, segments, minDefinedTemp, maxDefinedTemp);
