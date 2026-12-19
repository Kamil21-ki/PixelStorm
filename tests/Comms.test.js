import { describe, expect, it } from 'vitest';
import { VEHICLE_STATES } from '../src/entities/Vehicle.js';
import { CommsSystem } from '../src/systems/CommsSystem.js';
import { DISPATCH_ERRORS, DispatchSystem } from '../src/systems/DispatchSystem.js';
import { FleetSystem } from '../src/systems/FleetSystem.js';
import { Pathfinder } from '../src/world/Pathfinder.js';
import { validateZones } from '../src/world/zones.js';
import { balance, incidentData, map, setupZones, zonesData } from './support/zonesSetup.js';
import { read } from './support/incidentSetup.js';

const cfg = balance.comms;
const vehicleSpecs = read('../../data/vehicles.json');

function setup({ relays } = {}) {
  let comms;
  let fleet;
  const env = setupZones({
    onTick: () => {
      comms.update();
      fleet.update(0);
    },
  });
  fleet = new FleetSystem({
    map,
    pathfinder: new Pathfinder(map, env.bus),
    vehicleSpecs,
    dispatchBalance: balance.dispatch,
    bus: env.bus,
    clock: { delta: (ms) => ms },
  });
  fleet.spawnFromDepots();
  comms = new CommsSystem({ ...env, cfg, fleet, relays });
  fleet.comms = comms;
  return { ...env, comms, fleet };
}

describe('strefy i głębokość tunelu', () => {
  it('liczy głębokość od portali, poza tunelem -1', () => {
    const { zones } = setup();
    expect(zones.tunnelDepth(30, 15)).toBe(0);
    expect(zones.tunnelDepth(30, 18)).toBe(3);
    expect(zones.tunnelDepth(30, 21)).toBe(0);
    expect(zones.tunnelDepth(30, 14)).toBe(-1);
    expect(zones.zoneAt(12, 17).kind).toBe('industrial');
  });

  it('dane stref przechodzą walidację, a błędne są zgłaszane', () => {
    const ok = validateZones(zonesData, { templates: incidentData.templates, map });
    expect(ok).toEqual([]);
    const bad = JSON.parse(JSON.stringify(zonesData));
    bad.zones['tunnel-east'].relays[0].tile = { x: 5, y: 5 };
    bad.zones['industrial-south'].sensors[0].redTemplateId = 'nie-ma';
    const msgs = validateZones(bad, { templates: incidentData.templates, map });
    expect(msgs.some((m) => m.includes('przekaźnik musi stać w tunelu'))).toBe(true);
    expect(msgs.some((m) => m.includes('nieznany szablon "nie-ma"'))).toBe(true);
  });
});

describe('zasięg w tunelu', () => {
  it('płytko przy portalu i poza tunelem zasięg jest, w głębi zanika', () => {
    const { comms } = setup();
    expect(comms.isLinkedAt(30, 14)).toBe(true);
    expect(comms.isLinkedAt(30, 15)).toBe(true);
    expect(comms.isLinkedAt(30, 18)).toBe(false);
    expect(comms.isLinkedAt(12, 17)).toBe(true);
  });

  it('przekaźnik działa dopiero po czasie uruchomienia i obejmuje swój promień', () => {
    const { comms, tick, named } = setup();
    const r = comms.activate('relay-1');
    expect(r.ok).toBe(true);
    expect(comms.relayStatus('relay-1')).toBe('activating');
    tick(cfg.relayActivationSec - 1);
    expect(comms.isLinkedAt(30, 17)).toBe(false);
    tick(2);
    expect(comms.relayStatus('relay-1')).toBe('active');
    expect(named('relay:activated')).toHaveLength(1);
    expect(comms.isLinkedAt(30, 17)).toBe(true);
    expect(comms.isLinkedAt(30, 18)).toBe(true);
    expect(comms.isLinkedAt(30, 19)).toBe(false); // poza promieniem pierwszego przekaźnika
  });

  it('dwa przekaźniki pokrywają cały tunel; limit i duplikaty są odrzucane', () => {
    const { comms, tick } = setup({ relays: { available: 1 } });
    expect(comms.activate('relay-1').ok).toBe(true);
    expect(comms.activate('relay-1')).toEqual({ ok: false, reason: 'alreadyActive' });
    expect(comms.activate('relay-2')).toEqual({ ok: false, reason: 'noRelays' });
    expect(comms.activate('nie-ma')).toEqual({ ok: false, reason: 'unknownRelay' });
    tick(cfg.relayActivationSec + 1);

    const full = setup({ relays: { active: ['relay-1', 'relay-2'] } });
    for (let y = 15; y <= 21; y++) expect(full.comms.isLinkedAt(30, y)).toBe(true);
  });

  it('zgłasza utratę i odzyskanie łączności przez jednostkę', () => {
    const { comms, fleet, tick, named } = setup();
    const v = fleet.vehicles[0];
    v.position = { x: 30, y: 18 };
    tick(1);
    expect(named('comms:lost')).toEqual([{ unitId: v.id, incidentId: null }]);
    comms.activate('relay-1');
    tick(cfg.relayActivationSec + 1);
    expect(named('comms:restored')).toHaveLength(1);
  });
});

describe('jednostka bez łączności', () => {
  it('nie melduje przybycia, dopóki nie wróci zasięg (przekaźnik)', () => {
    const { comms, fleet, tick, named } = setup();
    const v = fleet.vehicles[0];
    v.position = { x: 30, y: 18 };
    v.state = VEHICLE_STATES.EN_ROUTE;
    v.incidentId = 'inc-1';
    fleet.onArrived(v);
    expect(named('unit:arrived')).toHaveLength(0);
    expect(v.state).toBe(VEHICLE_STATES.ON_SCENE);
    tick(5);
    expect(v.state).toBe(VEHICLE_STATES.ON_SCENE); // nie wraca do bazy bez meldunku
    comms.activate('relay-1');
    tick(cfg.relayActivationSec + 2);
    expect(named('unit:arrived')).toEqual([{ unitId: v.id, incidentId: 'inc-1' }]);
    expect(v.heldArrival).toBeNull();
  });

  it('z zasięgiem melduje od razu', () => {
    const { fleet, named } = setup();
    const v = fleet.vehicles[0];
    v.state = VEHICLE_STATES.EN_ROUTE;
    v.incidentId = 'inc-1';
    fleet.onArrived(v);
    expect(named('unit:arrived')).toHaveLength(1);
  });

  it('nie przyjmuje rozkazów od dyspozytora', async () => {
    const { fleet, incidents, bus, comms } = setup();
    const dispatch = new DispatchSystem({ fleet, incidents, pathfinder: fleet.pathfinder, bus });
    const inc = incidents.spawn({ templateId: 'trafficCollision' });
    const v = fleet.vehicles[0];
    v.position = { x: 30, y: 18 };
    const denied = await dispatch.dispatch(v.id, inc.id);
    expect(denied).toEqual({ ok: false, reason: DISPATCH_ERRORS.NO_COMMS });
    expect(comms.isUnitLinked(v)).toBe(false);
    v.position = { x: v.homeTile.x, y: v.homeTile.y };
    expect((await dispatch.dispatch(v.id, inc.id)).ok).toBe(true);
  });
});
