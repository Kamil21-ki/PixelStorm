import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { CityMap } from '../src/world/CityMap.js';
import { Pathfinder } from '../src/world/Pathfinder.js';
import { asciiMap } from './support/asciiMap.js';

const cityMap = () =>
  CityMap.fromTiled(
    JSON.parse(readFileSync(new URL('../assets/maps/test-city.tmj', import.meta.url), 'utf8')),
    'test-city.tmj',
  );
const has = (path, x, y) => path.some((t) => t.x === x && t.y === y);

const LOOP = ['sssss', 's...s', 'sssss'];

describe('Pathfinder', () => {
  it('znajduje najkrótszą trasę ze startem i celem', async () => {
    const pf = new Pathfinder(asciiMap(LOOP));
    const r = await pf.findPath({ x: 0, y: 0 }, { x: 4, y: 0 });
    expect(r.path).toHaveLength(5);
    expect(r.path[0]).toEqual({ x: 0, y: 0 });
    expect(r.path.at(-1)).toEqual({ x: 4, y: 0 });
    expect(r.cost).toBeCloseTo(4);
  });

  it('omija zablokowany kafel', async () => {
    const pf = new Pathfinder(asciiMap(LOOP));
    pf.blockTile(2, 0);
    const r = await pf.findPath({ x: 0, y: 0 }, { x: 4, y: 0 });
    expect(has(r.path, 2, 0)).toBe(false);
    expect(has(r.path, 2, 2)).toBe(true);
    expect(r.path).toHaveLength(9);
  });

  it('po odblokowaniu wraca do krótszej trasy', async () => {
    const pf = new Pathfinder(asciiMap(LOOP));
    pf.blockTile(2, 0);
    pf.unblockTile(2, 0);
    const r = await pf.findPath({ x: 0, y: 0 }, { x: 4, y: 0 });
    expect(r.path).toHaveLength(5);
  });

  it('emituje zdarzenia blokady i ignoruje kafle poza drogą', () => {
    const bus = { emit: vi.fn() };
    const pf = new Pathfinder(asciiMap(LOOP), bus);
    expect(pf.blockTile(1, 1)).toBe(false);
    expect(pf.blockTile(2, 0)).toBe(true);
    expect(pf.blockTile(2, 0)).toBe(false);
    expect(pf.unblockTile(2, 0)).toBe(true);
    expect(bus.emit.mock.calls).toEqual([
      ['map:tile-blocked', { x: 2, y: 0 }],
      ['map:tile-unblocked', { x: 2, y: 0 }],
    ]);
  });

  it('koszt zależy od typu drogi: dłuższa aleja wygrywa z krótszą ulicą', async () => {
    // Obie trasy mają 8 kroków: górą 7 kafli ulicy + 1 alei (~7.77), dołem 8 kafli alei (~6.15).
    const pf = new Pathfinder(asciiMap(['sssssss', 'a.....a', 'aaaaaaa']));
    const r = await pf.findPath({ x: 0, y: 1 }, { x: 6, y: 1 });
    expect(r.cost).toBeCloseTo(8 / 1.3, 5);
    expect(has(r.path, 3, 2)).toBe(true);
  });

  it('trasa przez most na mapie testowej i lista skrzyżowań', async () => {
    const pf = new Pathfinder(cityMap());
    const r = await pf.findPath({ x: 2, y: 14 }, { x: 35, y: 14 });
    expect(has(r.path, 20, 14)).toBe(true);
    expect(r.intersections).toEqual([1, 2]);
  });

  it('bez mostu nie ma przejazdu na drugi brzeg', async () => {
    const pf = new Pathfinder(cityMap());
    for (const x of [19, 20, 21]) pf.blockTile(x, 14);
    expect(await pf.findPath({ x: 2, y: 14 }, { x: 35, y: 14 })).toBeNull();
  });

  it('cel zablokowany albo poza drogą -> null', async () => {
    const pf = new Pathfinder(asciiMap(LOOP));
    expect(await pf.findPath({ x: 0, y: 0 }, { x: 2, y: 1 })).toBeNull();
    pf.blockTile(4, 0);
    expect(await pf.findPath({ x: 0, y: 0 }, { x: 4, y: 0 })).toBeNull();
  });

  it('nearestRoadTile przyciąga do drogi i pomija blokady', () => {
    const pf = new Pathfinder(asciiMap(LOOP));
    expect(pf.nearestRoadTile(2, 1)).toEqual({ x: 2, y: 0 });
    pf.blockTile(2, 0);
    expect(pf.nearestRoadTile(2, 1)).toEqual({ x: 2, y: 2 });
    expect(pf.nearestRoadTile(-1, 0)).toBeNull();
  });
});
