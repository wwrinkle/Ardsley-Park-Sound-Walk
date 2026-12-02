import { noteMidi } from '../../music/scale';
import basketballCourt, { CENTER_CIRCLE, LAYERS, layerLevel } from './index';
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

test('the layers come in toward the center circle, the organ last', () => {
  const order = (Object.keys(LAYERS) as (keyof typeof LAYERS)[]).sort((a, b) => LAYERS[b].silentM - LAYERS[a].silentM);
  expect(order).toEqual(['hats', 'drums', 'bass', 'organ']);
  expect(layerLevel('organ', 10)).toBe(0);
  expect(layerLevel('hats', 10)).toBe(1);
  for (const layer of order) {
    expect(layerLevel(layer, 0)).toBe(1);
    expect(layerLevel(layer, null)).toBe(0);
  }
});

test('the zone registers the center circle', () => {
  expect(basketballCourt.points?.map((p) => p.id)).toEqual([CENTER_CIRCLE]);
});
