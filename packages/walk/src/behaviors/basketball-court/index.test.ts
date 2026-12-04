import { noteMidi } from '../../music/scale';
import basketballCourt, { FULL_M, PART_POINTS, partLevel, SILENT_M } from './index';
import { PARTS } from './voices';
import { bassBar, bassNotes, bassScoop, hatBar, hatVelocity, kickBar, organBar, organNotes } from './pattern';

const low = () => 0;
const high = () => 0.99;
const midis = (...names: string[]) => names.map(noteMidi);

test('the organ plays a bar of four beats in B dorian, choosing each figure', () => {
  expect(organBar(low).map((n) => n.midi)).toEqual(midis('B4', 'C#5', 'D5', 'D5', 'D5', 'D5', 'D5', 'F#5', 'G#5'));
  expect(organBar(high).map((n) => n.midi)).toEqual(midis('B4', 'D5', 'E5', 'D5', 'D5', 'F#5', 'D5', 'G#5', 'A5'));
  const bar = organBar(low);
  // The notes fill the bar end to end.
  bar.forEach((n, i) => expect(n.at + n.length).toBeCloseTo(i + 1 < bar.length ? bar[i + 1].at : 1));
});

test('every organ note is in organNotes', () => {
  const notes = new Set(organNotes());
  for (const random of [low, high]) for (const n of organBar(random)) expect(notes.has(n.midi)).toBe(true);
});

test('the bass plays eighths, and eighths or sixths every fourth bar', () => {
  expect(bassBar(0, high)).toHaveLength(8);
  expect(bassBar(3, low)).toHaveLength(8);
  expect(bassBar(3, high)).toHaveLength(6);
  expect(new Set(bassBar(2).map((n) => n.midi))).toEqual(new Set(midis('D2')));
  // Bar 7 splits: F#2, then down to F#1.
  expect(bassBar(7, high).map((n) => n.midi)).toEqual(midis('F#2', 'F#2', 'F#2', 'F#1', 'F#1', 'F#1'));
  const notes = new Set(bassNotes());
  for (let bar = 0; bar < 8; bar++) for (const n of bassBar(bar)) expect(notes.has(n.midi)).toBe(true);
});

test("the bass's scoop and the hats' velocity sway over two bars", () => {
  expect(bassScoop(0)).toBeCloseTo(1.75);
  expect(bassScoop(0.5)).toBeCloseTo(3);
  expect(bassScoop(1.5)).toBeCloseTo(0.5);
  expect(hatVelocity(0.5)).toBeCloseTo(1);
  expect(hatVelocity(1.5)).toBeCloseTo(0.4);
});

test('the hats play pairs of sixteenths, the second sometimes a rest', () => {
  expect(hatBar(0, low).map((h) => h.kind)).toEqual(Array(16).fill('closed'));
  const rests = hatBar(0, high);
  expect(rests.map((h) => [h.at, h.kind])).toEqual(Array.from({ length: 8 }, (_, i) => [i / 8, 'open']));
});

test('the kick is four on the floor, and four or six every fourth bar', () => {
  expect(kickBar(0, high)).toEqual([0, 0.25, 0.5, 0.75]);
  expect(kickBar(7, high)).toHaveLength(6);
  expect(kickBar(7, low)).toHaveLength(4);
});

test('a part is full near its point and silent from SILENT_M', () => {
  expect(partLevel(FULL_M)).toBe(1);
  expect(partLevel(SILENT_M)).toBe(0);
  expect(partLevel(null)).toBe(0);
  // Across the court from a neighbor (10.5 m), it still comes through.
  expect(partLevel(10.5)).toBeGreaterThan(0.3);
});

test('the zone registers a point for each part', () => {
  expect(basketballCourt.points?.map((p) => p.id)).toEqual(PARTS.map((part) => PART_POINTS[part].id));
});
