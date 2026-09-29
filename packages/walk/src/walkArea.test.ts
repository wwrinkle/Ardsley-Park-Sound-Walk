import { ID_PATTERN } from '@sound-walk/core';
import zoneData from '../../../walk-data/zone-data.json';
import { BEHAVIORS } from './behaviors';
import { parseWalkData } from './walkArea';

describe('the registered zones', () => {
  it('have unique ids of lowercase words joined by hyphens', () => {
    const ids = BEHAVIORS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(ID_PATTERN);
  });
});

describe('walk-data/zone-data.json', () => {
  it('is valid against the schema and the registered zones', () => {
    expect(parseWalkData(zoneData).errors).toEqual([]);
  });
});
