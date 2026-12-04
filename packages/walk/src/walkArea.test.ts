import { checkRegistered } from '@ardsley-park-sound-walk/core';
import zoneData from '../../../walk-data/zone-data.json';
import { BEHAVIORS } from './behaviors';
import { parseWalkData } from './walkArea';

describe('the registered zones', () => {
  it('have unique ids of lowercase words joined by hyphens, for zones and points, and valid lap settings', () => {
    expect(checkRegistered(BEHAVIORS)).toEqual([]);
  });
});

describe('walk-data/zone-data.json', () => {
  it('is valid against the schema and the registered zones', () => {
    expect(parseWalkData(zoneData).errors).toEqual([]);
  });
});
