import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { Campaign, newCampaignState, validateCampaignState } from '../src/systems/Campaign.js';
import { Telemetry } from '../src/systems/Telemetry.js';
import {
  aggregateToGrid,
  analyzeHeat,
  blurGrid,
  campaignPoints,
  coverageAround,
  gridTotal,
  heatColor,
  isDeadZone,
  packPoints,
  topHotspots,
  unpackPoints,
} from '../src/systems/heatmap.js';
import { hotspotRows } from '../src/scenes/debriefModel.js';
import balance from '../data/balance.json';

const cfg = balance.heatmap;
const at = (grid, x, y) => grid.cells[y * grid.width + x];

// Mapa W x H: wszystkie kafle to drogi, kamera widzi kafle w odległości <= range.
const fakeMap = (width, height) => ({
  width,
  height,
  getBuilding: () => null,
  getRoad: () => ({}),
  districtAt: (x) => (x < width / 2 ? { name: 'Zachód' } : { name: 'Wschód' }),
});
const camera = (x, y, range) => ({
  sees: (t) => Math.hypot(t.x - x, t.y - y) <= range,
});

describe('agregacja do siatki', () => {
  it('zlicza zgłoszenia w kaflach i pomija punkty poza mapą', () => {
    const grid = aggregateToGrid(
      [
        { x: 1, y: 1 },
        { x: 1, y: 1 },
        { x: 3, y: 2 },
        { x: 9, y: 9 },
        { x: -1, y: 0 },
      ],
      5,
      4,
    );
    expect(at(grid, 1, 1)).toBe(2);
    expect(at(grid, 3, 2)).toBe(1);
    expect(gridTotal(grid)).toBe(3);
  });

  it('obsługuje wagi', () => {
    const grid = aggregateToGrid([{ x: 0, y: 0, w: 3 }], 2, 2, (p) => p.w);
    expect(at(grid, 0, 0)).toBe(3);
  });
});

describe('wygładzanie rozmyciem', () => {
  it('promień 0 zostawia siatkę bez zmian', () => {
    const raw = aggregateToGrid([{ x: 2, y: 2 }], 5, 5);
    expect(blurGrid(raw, 0).cells).toEqual(raw.cells);
  });

  it('zachowuje sumę, także przy krawędzi mapy', () => {
    const raw = aggregateToGrid(
      [
        { x: 0, y: 0 },
        { x: 5, y: 5 },
        { x: 5, y: 5 },
      ],
      10,
      10,
    );
    expect(gridTotal(blurGrid(raw, 3))).toBeCloseTo(3);
  });

  it('rozlewa ciepło symetrycznie i maleje z odległością', () => {
    const raw = aggregateToGrid([{ x: 5, y: 5 }], 11, 11);
    const blur = blurGrid(raw, 2);
    expect(at(blur, 5, 5)).toBeGreaterThan(at(blur, 6, 5));
    expect(at(blur, 6, 5)).toBeGreaterThan(at(blur, 7, 5));
    expect(at(blur, 7, 5)).toBeGreaterThan(0);
    expect(at(blur, 8, 5)).toBe(0);
    expect(at(blur, 4, 5)).toBeCloseTo(at(blur, 6, 5));
    expect(at(blur, 5, 4)).toBeCloseTo(at(blur, 5, 6));
  });

  it('zgłoszenia blisko siebie dają wyższy szczyt niż rozproszone', () => {
    const close = blurGrid(
      aggregateToGrid(
        [
          { x: 5, y: 5 },
          { x: 6, y: 5 },
        ],
        20,
        20,
      ),
      3,
    );
    const far = blurGrid(
      aggregateToGrid(
        [
          { x: 3, y: 5 },
          { x: 15, y: 5 },
        ],
        20,
        20,
      ),
      3,
    );
    expect(Math.max(...close.cells)).toBeGreaterThan(Math.max(...far.cells));
  });
});

describe('najgorętsze obszary', () => {
  it('wybiera szczyty od największego i wygasza okolicę', () => {
    const points = [
      ...Array(4).fill({ x: 3, y: 3 }),
      { x: 4, y: 3 },
      ...Array(2).fill({ x: 15, y: 15 }),
      { x: 25, y: 5 },
    ];
    const raw = aggregateToGrid(points, 30, 20);
    const spots = topHotspots(blurGrid(raw, 3), raw, { count: 3, separation: 6, radius: 3 });
    expect(spots).toHaveLength(3);
    expect(spots[0]).toMatchObject({ x: 3, y: 3, incidents: 5 });
    expect(spots[1]).toMatchObject({ x: 15, y: 15, incidents: 2 });
    expect(spots[2]).toMatchObject({ x: 25, y: 5, incidents: 1 });
    expect(spots[0].value).toBeGreaterThan(spots[1].value);
  });

  it('zwraca mniej obszarów, gdy zgłoszeń jest mało, i pustą listę bez zgłoszeń', () => {
    const raw = aggregateToGrid([{ x: 2, y: 2 }], 10, 10);
    expect(
      topHotspots(blurGrid(raw, 1), raw, { count: 3, separation: 20, radius: 2 }),
    ).toHaveLength(1);
    const none = aggregateToGrid([], 10, 10);
    expect(topHotspots(none, none, { count: 3, separation: 5, radius: 2 })).toEqual([]);
  });
});

describe('martwe strefy kamer', () => {
  const tiles = [];
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) tiles.push({ x, y, building: false });

  it('liczy odsetek widzianych kafli w promieniu', () => {
    const covered = new Set(tiles.filter((t) => t.x < 5).map((t) => `${t.x},${t.y}`));
    expect(coverageAround({ x: 2, y: 5 }, 1, tiles, covered)).toBe(1);
    expect(coverageAround({ x: 8, y: 5 }, 1, tiles, covered)).toBe(0);
    const edge = coverageAround({ x: 4, y: 5 }, 1, tiles, covered);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });

  it('brak kafli do monitorowania to zero pokrycia', () => {
    expect(coverageAround({ x: 0, y: 0 }, 2, [], new Set())).toBe(0);
  });

  it('próg martwej strefy', () => {
    expect(isDeadZone(0.1, 0.25)).toBe(true);
    expect(isDeadZone(0.25, 0.25)).toBe(true);
    expect(isDeadZone(0.6, 0.25)).toBe(false);
  });

  it('analyzeHeat oznacza hotspot poza zasięgiem kamer', () => {
    const map = fakeMap(40, 20);
    const points = [
      ...Array(5).fill({ x: 5, y: 10, type: 'fire' }),
      ...Array(3).fill({ x: 33, y: 10, type: 'collision' }),
    ];
    const result = analyzeHeat({ points, map, cameras: [camera(5, 10, 6)], cfg });
    const [hot, cold] = result.hotspots;
    expect(hot).toMatchObject({ x: 5, y: 10, deadZone: false });
    expect(hot.coverage).toBeGreaterThan(cfg.deadZoneMaxCoverage);
    expect(cold).toMatchObject({ x: 33, y: 10, deadZone: true, coverage: 0 });
    expect(result.total).toBe(8);
  });

  it('dodanie kamery usuwa martwą strefę', () => {
    const map = fakeMap(40, 20);
    const points = Array(4).fill({ x: 30, y: 5, type: 'fire' });
    const without = analyzeHeat({ points, map, cameras: [], cfg });
    const withCam = analyzeHeat({ points, map, cameras: [camera(30, 5, 8)], cfg });
    expect(without.hotspots[0].deadZone).toBe(true);
    expect(withCam.hotspots[0].deadZone).toBe(false);
  });

  it('wiersze listy: dzielnica, liczba zgłoszeń i podpowiedź tylko dla martwej strefy', () => {
    const map = fakeMap(40, 20);
    const rows = hotspotRows(
      [
        { x: 5, y: 3, incidents: 4, deadZone: false },
        { x: 30, y: 3, incidents: 2, deadZone: true },
      ],
      map,
    );
    expect(rows[0]).toMatchObject({ rank: 1, label: 'Zachód (5, 3)', incidents: 4, hint: null });
    expect(rows[1].hint).toBe('Obszar poza zasięgiem kamer');
  });
});

describe('kolory ciepła', () => {
  const ui = {
    stops: [
      { at: 0, color: 0x0000ff },
      { at: 1, color: 0xff0000 },
    ],
    minAlpha: 0.2,
    maxAlpha: 0.8,
    minShare: 0.05,
  };

  it('chłodno -> gorąco, rosnąca przezroczystość', () => {
    const low = heatColor(0.1, ui);
    const high = heatColor(1, ui);
    expect(high.color).toBe(0xff0000);
    expect(low.color & 255).toBeGreaterThan(high.color & 255);
    expect(high.alpha).toBeGreaterThan(low.alpha);
  });

  it('poniżej progu plama jest niewidoczna', () => {
    expect(heatColor(0.01, ui)).toBeNull();
    expect(heatColor(0, ui)).toBeNull();
  });
});

describe('telemetria i kampania', () => {
  it('telemetria zapisuje pozycję i typ zgłoszenia', () => {
    const bus = new EventEmitter();
    const telemetry = new Telemetry({
      bus,
      cfg: { csvDelimiter: ';', decimals: 1 },
      shiftId: 's',
      now: () => 0,
    });
    bus.emit('incident:created', {
      id: 'a',
      type: 'fire',
      templateId: 't',
      severity: 1,
      position: { x: 7, y: 9 },
      districtId: 'residential',
    });
    expect(telemetry.points()).toEqual([{ x: 7, y: 9, type: 'fire' }]);
    expect(telemetry.csv().incidents.split('\r\n')[1]).toContain(';7;9;residential');
  });

  it('zapis punktów w kampanii: powtórka zastępuje, debug nie zapisuje, kształt jest walidowany', () => {
    const state = newCampaignState(balance.scoring.budget);
    const catalog = { nodes: {}, placementSlots: [], branches: {} };
    const campaign = new Campaign({
      state,
      catalog,
      budgetCfg: balance.scoring.budget,
      heatmapCfg: { maxStoredPerShift: 2 },
    });
    const make = (shiftId, n, extra = {}) => ({
      shiftId,
      stars: 1,
      report: null,
      incidentPoints: Array.from({ length: n }, (_, i) => ({ x: i, y: 1, type: 'fire' })),
      ...extra,
    });
    campaign.awardShift(make('s1', 5));
    expect(campaign.shiftHeat('s1')).toHaveLength(2); // limit z balance.heatmap
    campaign.awardShift(make('s1', 1));
    expect(campaign.shiftHeat('s1')).toHaveLength(1); // powtórka zastępuje
    campaign.awardShift(make('s2', 2));
    expect(campaign.campaignHeat()).toHaveLength(3);
    expect(campaign.campaignHeat('s2')).toHaveLength(1);
    campaign.awardShift(make('s3', 2, { debug: true }));
    expect(campaign.shiftHeat('s3')).toEqual([]);
    expect(validateCampaignState(state)).toBeNull();
    expect(validateCampaignState({ ...state, heatmap: { s1: [['x']] } })).toMatch(/heatmap/);
  });

  it('zapis sprzed mapy cieplnej (bez pola) jest poprawny', () => {
    const { heatmap, ...old } = newCampaignState(balance.scoring.budget);
    expect(heatmap).toEqual({});
    expect(validateCampaignState(old)).toBeNull();
  });

  it('pakowanie i sumowanie punktów', () => {
    const packed = packPoints([{ x: 1, y: 2, type: 'fire' }], 10);
    expect(unpackPoints(packed)).toEqual([{ x: 1, y: 2, type: 'fire' }]);
    expect(campaignPoints({ a: packed, b: packed })).toHaveLength(2);
  });
});
