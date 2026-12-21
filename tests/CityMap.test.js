import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CityMap } from '../src/world/CityMap.js';
import { MapError } from '../src/world/MapError.js';

const FILE = 'test-city.tmj';
const raw = readFileSync(new URL('../assets/maps/test-city.tmj', import.meta.url), 'utf8');
const fresh = () => JSON.parse(raw);
const layer = (json, name) => json.layers.find((l) => l.name === name);
const tileProps = (json, id) => json.tilesets[0].tiles.find((t) => t.id === id).properties;
const loadWith = (mutate) => {
  const json = fresh();
  mutate(json);
  return () => CityMap.fromTiled(json, FILE);
};

describe('CityMap - mapa testowa', () => {
  const map = CityMap.fromTiled(fresh(), FILE);

  it('ma wymiary 40x30 i kafel 32 px', () => {
    expect(map.width).toBe(40);
    expect(map.height).toBe(30);
    expect(map.tileSize).toBe(32);
    expect(map.grid.toWalkableMatrix()).toHaveLength(30);
    expect(map.grid.toWalkableMatrix()[0]).toHaveLength(40);
  });

  it('buduje siatkę przejezdności: droga tak, rzeka i budynki nie, most tak', () => {
    expect(map.grid.isPassable(5, 14)).toBe(true); // aleja
    expect(map.getTerrain(20, 5)).toBe('water');
    expect(map.grid.isPassable(20, 5)).toBe(false); // rzeka
    expect(map.getRoad(20, 14).roadType).toBe('bridge');
    expect(map.grid.isPassable(20, 14)).toBe(true); // most
    expect(map.getBuilding(3, 7).kind).toBe('office');
    expect(map.grid.isPassable(3, 7)).toBe(false);
    expect(map.grid.isPassable(-1, 0)).toBe(false);
  });

  it('koszt przejazdu wynika ze speedFactor', () => {
    expect(map.grid.getCost(5, 14)).toBeCloseTo(1 / 1.3);
    expect(map.grid.getCost(9, 20)).toBe(1);
    expect(map.grid.getCost(20, 14)).toBeCloseTo(1 / 0.8);
    expect(map.grid.getCost(0, 0)).toBe(Infinity);
  });

  it('wczytuje trzy skrzyżowania z sąsiedztwem', () => {
    expect(map.intersections.map((n) => n.id)).toEqual([1, 2, 3]);
    expect(map.getIntersection(1).tile).toEqual({ x: 9, y: 14 });
    expect(map.getIntersection(1).neighbors).toEqual([2]);
    expect(map.getIntersection(2).neighbors).toEqual([1, 3]);
    expect(map.getIntersection(3).neighbors).toEqual([2]);
  });

  it('przypisuje skrzyżowaniom odcinki, w tym ślepe', () => {
    expect(map.getIntersection(1).segments).toHaveLength(4);
    expect(map.getIntersection(2).segments).toHaveLength(4);
    expect(map.getIntersection(3).segments).toHaveLength(3);
    // 4 + 4 + 3 końcówek, 2 odcinki liczone z obu stron
    expect(map.segments).toHaveLength(9);
    const deadEnds = map.segments.filter((s) => s.to === null);
    expect(deadEnds).toHaveLength(7);
  });

  it('odcinek przez most łączy obie dzielnice', () => {
    const bridge = map.segments.find((s) => s.tiles.some((t) => t.x === 20 && t.y === 14));
    expect([bridge.from, bridge.to].sort()).toEqual([1, 2]);
    expect(bridge.tiles).toHaveLength(30 - 9 - 1);
    expect(bridge.length).toBe(21);
    expect(map.getIntersection(1).segments).toContain(bridge.id);
    expect(map.getIntersection(2).segments).toContain(bridge.id);
  });

  it('rozpoznaje dzielnice', () => {
    expect(map.districts.map((d) => d.id)).toEqual(['office-center', 'residential']);
    expect(map.districtAt(5, 5).name).toBe('Centrum biurowe');
    expect(map.districtAt(35, 25).id).toBe('residential');
    expect(map.districtAt(20, 10)).toBeNull(); // rzeka
  });

  it('ma po jednej bazie każdej służby z dojazdem do drogi', () => {
    expect(map.depots.map((d) => d.service).sort()).toEqual(['ambulance', 'fire', 'police']);
    for (const d of map.depots) {
      expect(map.grid.isPassable(d.accessTile.x, d.accessTile.y)).toBe(true);
    }
    expect(map.cameraSlots.length).toBeGreaterThan(0);
  });

  it('ma 2 szpitale z pojemnością, specjalizacją i dojazdem do drogi', () => {
    expect(map.hospitals.map((h) => [h.name, h.capacity, h.specialty])).toEqual([
      ['Szpital Miejski', 6, 'general'],
      ['Centrum Urazowe', 4, 'trauma'],
    ]);
    for (const h of map.hospitals) {
      expect(map.grid.isPassable(h.accessTile.x, h.accessTile.y)).toBe(true);
    }
    expect(map.districtAt(map.hospitals[0].tile.x, map.hospitals[0].tile.y).id).toBe(
      'office-center',
    );
    expect(map.districtAt(map.hospitals[1].tile.x, map.hospitals[1].tile.y).id).toBe('residential');
  });
});

describe('CityMap - warstwa szpitali', () => {
  const hospitalProps = (j, i = 0) => layer(j, 'hospitals').objects[i].properties;
  const setProp = (j, name, value) => {
    hospitalProps(j).find((p) => p.name === name).value = value;
  };

  it('warstwa jest opcjonalna: mapa bez niej nie ma szpitali', () => {
    const json = fresh();
    json.layers = json.layers.filter((l) => l.name !== 'hospitals');
    expect(CityMap.fromTiled(json, FILE).hospitals).toEqual([]);
  });

  it('zgłasza złą specjalizację ze wskazaniem obiektu i pola', () => {
    expect(loadWith((j) => setProp(j, 'specialty', 'pediatria'))).toThrow(
      /warstwa "hospitals", obiekt id \d+ "Szpital Miejski", pole "specialty"/,
    );
  });

  it.each([0, -3, 2.5, 'dużo'])('zgłasza błędną pojemność %s', (capacity) => {
    expect(loadWith((j) => setProp(j, 'capacity', capacity))).toThrow(
      /warstwa "hospitals", obiekt id \d+ "Szpital Miejski", pole "capacity"/,
    );
  });

  it('zgłasza szpital oddalony od drogi', () => {
    const load = loadWith((j) => {
      const o = layer(j, 'hospitals').objects[0];
      [o.x, o.y] = [32 * 2 + 16, 32 * 2 + 16];
    });
    expect(load).toThrow(/warstwa "hospitals".*szpital nie przylega do drogi/);
  });

  it('zgłasza powtórzoną nazwę i brak nazwy', () => {
    expect(loadWith((j) => (layer(j, 'hospitals').objects[1].name = 'Szpital Miejski'))).toThrow(
      /pole "name".*powtórzona nazwa/,
    );
    expect(loadWith((j) => (layer(j, 'hospitals').objects[0].name = ''))).toThrow(
      /pole "name".*musi mieć nazwę/,
    );
  });

  it('zgłasza złą warstwę (kafelkowa zamiast obiektowej)', () => {
    expect(loadWith((j) => (layer(j, 'hospitals').type = 'tilelayer'))).toThrow(
      /warstwa "hospitals": oczekiwano typu "objectgroup"/,
    );
  });
});

describe('CityMap - błędy mapy', () => {
  it('zgłasza brak warstwy', () => {
    const load = loadWith((j) => (j.layers = j.layers.filter((l) => l.name !== 'roads')));
    expect(load).toThrow(MapError);
    expect(load).toThrow('Mapa "test-city.tmj", warstwa "roads": brak wymaganej warstwy');
  });

  it('zgłasza brak właściwości kafla z miejscem wystąpienia', () => {
    const load = loadWith((j) => {
      const props = tileProps(j, 4);
      props.splice(
        props.findIndex((p) => p.name === 'speedFactor'),
        1,
      );
    });
    expect(load).toThrow(
      /warstwa "roads", kafel \(2, 14\) \[tileset "city-placeholder", id 4\]: brak właściwości "speedFactor"/,
    );
  });

  it('zgłasza błędne pole w nagłówku mapy', () => {
    expect(loadWith((j) => (j.width = 'czterdzieści'))).toThrow(
      'Mapa "test-city.tmj", pole "width": oczekiwano dodatniej liczby całkowitej',
    );
  });

  it('zgłasza nieznany typ służby', () => {
    const load = loadWith((j) => {
      layer(j, 'depots').objects[0].properties[0].value = 'straz';
    });
    expect(load).toThrow(/warstwa "depots", obiekt id \d+ "Remiza straży", pole "service"/);
  });

  it('zgłasza skrzyżowanie poza drogą', () => {
    const load = loadWith((j) => {
      layer(j, 'intersections').objects[0].x = 16;
    });
    expect(load).toThrow(/skrzyżowanie poza drogą \(kafel 0, 14\)/);
  });

  it('zgłasza rozwidlenie bez skrzyżowania', () => {
    const load = loadWith((j) => {
      layer(j, 'intersections').objects = layer(j, 'intersections').objects.slice(0, 2);
    });
    expect(load).toThrow(/kafel \(30, 22\): rozwidlenie drogi bez skrzyżowania/);
  });

  it('zgłasza drogę na wodzie bez mostu', () => {
    const load = loadWith((j) => {
      const roads = layer(j, 'roads');
      roads.data[14 * 40 + 20] = 4; // gid 4 = street
    });
    expect(load).toThrow(/kafel \(20, 14\).*użyj roadType "bridge"/);
  });

  it('zgłasza tileset zewnętrzny', () => {
    const load = loadWith((j) => (j.tilesets = [{ firstgid: 1, source: 'city.tsj' }]));
    expect(load).toThrow(/tileset zewnętrzny "city.tsj"/);
  });
});
