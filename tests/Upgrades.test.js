import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { Campaign, newCampaignState } from '../src/systems/Campaign.js';
import { CameraSystem, createCameraForSlot } from '../src/systems/CameraSystem.js';
import {
  aggregateEffects,
  applyVehicleEffects,
  checkPurchase,
  validateUpgrades,
} from '../src/systems/Upgrades.js';
import { coveredTiles, monitoredTiles, newBuildingsSeen } from '../src/systems/coverage.js';
import { CityMap } from '../src/world/CityMap.js';
import { estimateTravelSec } from '../src/entities/Vehicle.js';
import {
  balance,
  incidentData,
  read,
  setupSystems,
  vehicleSpecs,
} from './support/incidentSetup.js';
import { readdirSync } from 'node:fs';

const catalog = read('../../data/upgrades.json');
const cameraData = read('../../data/cameras.json');
const budgetCfg = balance.scoring.budget;
const shiftFiles = readdirSync(new URL('../data/shifts/', import.meta.url));
const shifts = shiftFiles.map((f) => read(`../../data/shifts/${f}`));
const baseSlots = [...new Set(shifts.flatMap((s) => s.start.cameras))];
const mapOf = () => CityMap.fromTiled(read('../../assets/maps/test-city.tmj'), 'test-city.tmj');

const make = (budget = 100000, stars = 12) => {
  const state = newCampaignState(budgetCfg);
  state.budget = budget;
  state.progress = { a: Math.min(3, stars), b: Math.min(3, stars - 3), c: 3, d: 3 };
  if (stars < 4) delete state.progress.b;
  if (stars < 7) delete state.progress.c;
  if (stars < 10) delete state.progress.d;
  const changes = [];
  const campaign = new Campaign({ state, catalog, budgetCfg, onChange: (s) => changes.push(s) });
  return { campaign, state, changes };
};

describe('data/upgrades.json', () => {
  it('katalog jest poprawny względem wozów i slotów mapy', () => {
    const map = mapOf();
    const problems = validateUpgrades(catalog, {
      vehicleIds: Object.keys(vehicleSpecs),
      slotIds: map.cameraSlots.map((s) => s.id),
      baseSlotIds: baseSlots,
    });
    expect(problems).toEqual([]);
  });

  it('walidacja wskazuje błędy: cykl tierów, nieznany wóz, koszt, brak slotów', () => {
    const bad = JSON.parse(JSON.stringify(catalog));
    bad.nodes['cam-fov-2'].requires = ['cam-fov-2'];
    bad.nodes['cam-fov-1'].cost = 0;
    bad.nodes['fire-speed-1'].effects[0].vehicle = 'tank';
    bad.nodes['cam-install-1'].requires = ['cam-install-3'];
    bad.placementSlots = [12];
    const problems = validateUpgrades(bad, {
      vehicleIds: Object.keys(vehicleSpecs),
      slotIds: [12],
      baseSlotIds: baseSlots,
    }).join('\n');
    expect(problems).toContain('nodes.cam-fov-2.requires');
    expect(problems).toContain('nodes.cam-fov-1.cost');
    expect(problems).toContain('nieznany wóz "tank"');
    expect(problems).toContain('"cam-install-3" musi mieć niższy tier');
    expect(problems).toContain('za mało slotów');
  });

  it('LPR i drony są w kolejnych tierach rozszerzeń', () => {
    expect(catalog.nodes['ext-lpr'].tier).toBeGreaterThan(1);
    expect(catalog.nodes['ext-drone'].tier).toBeGreaterThan(catalog.nodes['ext-lpr'].tier);
    expect(catalog.nodes['ext-drone'].requires).toContain('ext-lpr');
  });
});

describe('zakup ulepszenia', () => {
  it('odejmuje koszt z JSON, zapisuje stan i emituje zdarzenie', () => {
    const bus = new EventEmitter();
    const events = [];
    bus.on('upgrade:purchased', (e) => events.push(e));
    const { campaign, changes } = make(5000, 0);
    campaign.bus = bus;
    const cost = catalog.nodes['cam-fov-1'].cost;
    expect(campaign.purchase('cam-fov-1')).toEqual({ ok: true });
    expect(campaign.budget).toBe(5000 - cost);
    expect(campaign.owns('cam-fov-1')).toBe(true);
    expect(changes).toHaveLength(1);
    expect(events).toEqual([{ id: 'cam-fov-1', cost, budget: 5000 - cost }]);
  });

  it('odmawia: za mało środków, brak wymaganych ulepszeń, brak gwiazdek, już kupione', () => {
    const { campaign } = make(1000, 0);
    expect(campaign.purchase('cam-fov-1')).toMatchObject({ ok: false, reason: 'funds' });
    const rich = make(100000, 0).campaign;
    expect(rich.purchase('cam-install-2')).toMatchObject({
      ok: false,
      reason: 'locked',
      missing: ['cam-install-1'],
    });
    rich.purchase('cam-fov-1');
    expect(rich.purchase('cam-fov-2')).toMatchObject({ ok: false, reason: 'stars' });
    expect(rich.purchase('cam-fov-1')).toMatchObject({ ok: false, reason: 'owned' });
    expect(rich.purchase('nie-ma')).toMatchObject({ ok: false, reason: 'unknown' });
    expect(rich.budget).toBe(100000 - catalog.nodes['cam-fov-1'].cost);
  });

  it('wymagania gwiazdek spełnione postępem kampanii odblokowują ulepszenie', () => {
    const { campaign } = make(100000, 12);
    campaign.purchase('cam-fov-1');
    expect(campaign.purchase('cam-fov-2')).toEqual({ ok: true });
  });

  it('checkPurchase nie zmienia stanu', () => {
    const owned = [];
    const res = checkPurchase(catalog, 'cam-fov-1', { owned, budget: 5000, totalStars: 0 });
    expect(res.ok).toBe(true);
    expect(owned).toEqual([]);
  });

  it('całe drzewko da się kupić po kolei przy odpowiednim budżecie i gwiazdkach', () => {
    const { campaign } = make(1_000_000, 12);
    const order = Object.keys(catalog.nodes).sort(
      (a, b) => catalog.nodes[a].tier - catalog.nodes[b].tier,
    );
    for (const id of order) expect(campaign.purchase(id), id).toEqual({ ok: true });
    expect(campaign.effects().features.sort()).toEqual(['drone', 'lpr']);
  });
});

describe('montaż kamer', () => {
  it('wymaga kupionego "Montażu kamery AI" i wolnego slotu z listy', () => {
    const { campaign } = make(100000, 0);
    const slot = catalog.placementSlots[0];
    expect(campaign.placeCamera(slot)).toMatchObject({ ok: false, reason: 'noCredits' });
    campaign.purchase('cam-install-1');
    expect(campaign.cameraCredits).toBe(1);
    expect(campaign.placeCamera(6)).toMatchObject({ ok: false, reason: 'badSlot' });
    expect(campaign.placeCamera(slot)).toEqual({ ok: true });
    expect(campaign.placeCamera(slot)).toMatchObject({ ok: false, reason: 'occupied' });
    expect(campaign.cameraCredits).toBe(0);
    expect(campaign.cameraSlots).toEqual([slot]);
    expect(campaign.removeCamera(slot)).toEqual({ ok: true });
    expect(campaign.cameraCredits).toBe(1);
  });

  it('stan z nieznanymi ulepszeniami i slotami jest czyszczony po wczytaniu', () => {
    const state = {
      ...newCampaignState(budgetCfg),
      upgrades: ['cam-install-1', 'stare'],
      cameras: [12, 99, 13],
    };
    const campaign = new Campaign({ state, catalog, budgetCfg });
    expect(campaign.state.upgrades).toEqual(['cam-install-1']);
    expect(campaign.cameraSlots).toEqual([12]); // 99 nie istnieje, 13 ponad limit kamer
  });
});

describe('ulepszenie realnie zmienia dyżur', () => {
  const map = mapOf();
  const isBlocked = (x, y) => Boolean(map.getBuilding(x, y));
  const tiles = monitoredTiles(map);
  const baseCameras = () =>
    map.cameraSlots
      .map((slot, i) => ({ slot, number: i + 1 }))
      .filter(({ slot }) => baseSlots.includes(slot.id))
      .map(({ slot, number }) => createCameraForSlot(cameraData, slot, number));

  it('każdy slot montażu obejmuje martwą strefę (budynki, których nie widzą kamery stałe)', () => {
    const covered = coveredTiles(map, baseCameras(), tiles);
    for (const id of catalog.placementSlots) {
      const slot = map.cameraSlots.find((s) => s.id === id);
      const cam = createCameraForSlot(cameraData, slot, 1);
      expect(newBuildingsSeen(map, cam, covered, tiles), `slot ${id}`).toBeGreaterThan(0);
    }
  });

  it('zgłoszenie w martwej strefie: bez nowej kamery niewykryte, z kamerą wykryte', () => {
    const covered = coveredTiles(map, baseCameras(), tiles);
    const slot = map.cameraSlots.find((s) => s.id === catalog.placementSlots[0]);
    const cam = createCameraForSlot(cameraData, slot, 1);
    const target = tiles.find(
      (t) => t.building && !covered.has(`${t.x},${t.y}`) && cam.sees(t, isBlocked),
    );
    expect(target).toBeTruthy();

    const run = (enabledSlots) => {
      const { bus, incidents } = setupSystems(map, {
        data: incidentData,
        schedule: [{ atSec: 0, templateId: 'officeFire', position: { x: target.x, y: target.y } }],
      });
      new CameraSystem({ cameraData, map, incidents, bus, enabledSlots });
      incidents.update(1);
      return incidents.active()[0].state;
    };
    expect(run(baseSlots)).toBe('reported');
    expect(run([...baseSlots, slot.id])).toBe('detected');
  });

  it('kupione soczewki i optyka powiększają kąt i zasięg kamer', () => {
    const { campaign } = make(100000, 12);
    campaign.purchase('cam-fov-1');
    campaign.purchase('cam-range-1');
    const fx = campaign.effects();
    const slot = map.cameraSlots[0];
    const plain = createCameraForSlot(cameraData, slot, 1);
    const upgraded = createCameraForSlot(cameraData, slot, 1, {
      fovDeg: fx.cameraFovDeg,
      rangeTiles: fx.cameraRangeTiles,
    });
    expect(upgraded.fov).toBe(plain.fov + 20);
    expect(upgraded.range).toBe(plain.range + 2);
    const seenPlain = coveredTiles(map, [plain], tiles).size;
    expect(coveredTiles(map, [upgraded], tiles).size).toBeGreaterThan(seenPlain);
  });

  it('szybszy wóz: krótszy czas dojazdu, oryginalne dane bez zmian', () => {
    const { campaign } = make(100000, 12);
    campaign.purchase('fire-speed-1');
    campaign.purchase('fire-spec');
    const specs = applyVehicleEffects(vehicleSpecs, campaign.effects());
    const before = vehicleSpecs.fireTruck;
    const after = specs.fireTruck;
    expect(after.speed).toBeGreaterThan(before.speed);
    expect(after.acceleration).toBeGreaterThan(before.acceleration);
    expect(after.capabilities).toContain('technicalRescue');
    expect(estimateTravelSec(40, after.speed, after.acceleration)).toBeLessThan(
      estimateTravelSec(40, before.speed, before.acceleration),
    );
    expect(specs.ambulance).toEqual(vehicleSpecs.ambulance);
    expect(vehicleSpecs.fireTruck.capabilities).not.toContain('technicalRescue');
  });

  it('aggregateEffects sumuje bonusy tego samego wozu', () => {
    const fx = aggregateEffects(catalog, ['fire-speed-1', 'fire-spec']);
    expect(fx.vehicles.fireTruck).toMatchObject({ speedPct: 25, accelerationPct: 30 });
  });
});
