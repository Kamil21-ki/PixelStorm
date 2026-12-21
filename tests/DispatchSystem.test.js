import { describe, expect, it } from 'vitest';
import { estimateTravelSec } from '../src/entities/Vehicle.js';
import { DISPATCH_ERRORS } from '../src/systems/DispatchSystem.js';
import { asciiMap } from './support/asciiMap.js';
import { FRAME_MS, depot, setupSystems, vehicleSpecs } from './support/incidentSetup.js';

// Droga 0..20; straż na 0, karetka na 20, policja na 10.
const lineMap = () =>
  asciiMap(['s'.repeat(21)], {
    depots: [depot('fire', 0, 0, 1), depot('ambulance', 20, 0, 2), depot('police', 10, 0, 3)],
  });

function run(fleet, incidents, done, maxFrames = 100000) {
  for (let i = 0; i < maxFrames; i++) {
    fleet.update(FRAME_MS);
    incidents.update(FRAME_MS);
    if (done()) return;
  }
  throw new Error('warunek niespełniony');
}

describe('DispatchSystem', () => {
  it('lista wolnych jednostek: ETA z trasy, dopasowanie typu, kolejność', async () => {
    const { dispatch, incidents } = setupSystems(lineMap());
    // kolizja: wymaga policji i karetki
    const inc = incidents.spawn({ templateId: 'trafficCollision', position: { x: 16, y: 0 } });
    inc.detect(); // dokładna lokalizacja -> cel (16, 0)
    const options = await dispatch.getOptions(inc.id);
    const eta = (type, dist) =>
      estimateTravelSec(dist, vehicleSpecs[type].speed, vehicleSpecs[type].acceleration);
    expect(options).toEqual([
      expect.objectContaining({ typeId: 'ambulance', matches: true }),
      expect.objectContaining({ typeId: 'policeCar', matches: true }),
      expect.objectContaining({ typeId: 'fireTruck', matches: false }),
    ]);
    expect(options[0].etaSec).toBeCloseTo(eta('ambulance', 4));
    expect(options[1].etaSec).toBeCloseTo(eta('policeCar', 6));
    expect(options[2].etaSec).toBeCloseTo(eta('fireTruck', 16));
  });

  it('nieosiągalna jednostka ma etaSec null i trafia na koniec grupy', async () => {
    const map = asciiMap(['sssss.sssss'], {
      depots: [depot('fire', 0, 0, 1), depot('fire', 10, 0, 2)],
    });
    const { dispatch, incidents } = setupSystems(map);
    const inc = incidents.spawn({ templateId: 'officeFire', position: { x: 8, y: 0 } });
    const options = await dispatch.getOptions(inc.id);
    expect(options.map((o) => o.etaSec === null)).toEqual([false, true]);
  });

  it('wysłanie zmienia stany zgłoszenia i pojazdu; dojazd -> onScene', async () => {
    const { dispatch, incidents, fleet, events } = setupSystems(lineMap());
    const inc = incidents.spawn({ templateId: 'trafficCollision', position: { x: 16, y: 0 } });
    const amb = fleet.get('ambulance-1');
    const result = await dispatch.dispatch(amb.id, inc.id);
    expect(result).toMatchObject({ ok: true });
    expect(result.etaSec).toBeGreaterThan(0);
    expect(inc.state).toBe('dispatched');
    expect(inc.assignedUnits).toEqual([{ unitId: amb.id, service: 'ambulance' }]);
    expect(amb.state).toBe('enRoute');
    expect(amb.incidentId).toBe(inc.id);
    expect(events).toContainEqual([
      'incident:updated',
      { id: inc.id, state: 'dispatched', previous: 'reported' },
    ]);
    run(fleet, incidents, () => amb.state === 'onScene');
    expect(inc.state).toBe('onScene');
    expect(inc.unitsOnScene).toEqual([amb.id]);
    // zajęta jednostka znika z listy wolnych
    expect((await dispatch.getOptions(inc.id)).map((o) => o.unitId)).not.toContain(amb.id);
  });

  it('odrzuca wysłanie zajętej jednostki', async () => {
    const { dispatch, incidents, fleet } = setupSystems(lineMap());
    const a = incidents.spawn({ templateId: 'trafficCollision', position: { x: 16, y: 0 } });
    const b = incidents.spawn({ templateId: 'chemicalSpill', position: { x: 4, y: 0 } });
    const police = fleet.get('policeCar-1');
    expect((await dispatch.dispatch(police.id, a.id)).ok).toBe(true);
    const second = await dispatch.dispatch(police.id, b.id);
    expect(second).toEqual({ ok: false, reason: DISPATCH_ERRORS.UNIT_BUSY });
    expect(b.state).toBe('reported');
    expect(b.assignedUnits).toEqual([]);
    expect(police.incidentId).toBe(a.id);
  });

  it('równoczesne wysłanie tej samej jednostki: drugie odrzucone', async () => {
    const { dispatch, incidents } = setupSystems(lineMap());
    const a = incidents.spawn({ templateId: 'trafficCollision', position: { x: 16, y: 0 } });
    const b = incidents.spawn({ templateId: 'trafficCollision', position: { x: 2, y: 0 } });
    const [r1, r2] = await Promise.all([
      dispatch.dispatch('policeCar-1', a.id),
      dispatch.dispatch('policeCar-1', b.id),
    ]);
    expect(r1.ok).toBe(true);
    expect(r2).toEqual({ ok: false, reason: DISPATCH_ERRORS.UNIT_BUSY });
  });

  it('odrzuca zamknięte zgłoszenie i nieznane identyfikatory', async () => {
    const { dispatch, incidents } = setupSystems(lineMap());
    const inc = incidents.spawn({ templateId: 'officeFire', position: { x: 5, y: 0 } });
    incidents.close(inc, 'failed');
    expect(await dispatch.dispatch('fireTruck-1', inc.id)).toEqual({
      ok: false,
      reason: DISPATCH_ERRORS.INCIDENT_CLOSED,
    });
    expect(await dispatch.getOptions(inc.id)).toEqual([]);
    expect((await dispatch.dispatch('nope', inc.id)).reason).toBe(DISPATCH_ERRORS.UNKNOWN_UNIT);
    expect((await dispatch.dispatch('fireTruck-1', 'nope')).reason).toBe(
      DISPATCH_ERRORS.UNKNOWN_INCIDENT,
    );
  });

  it('blokada odcinająca najbliższy kafel: cel zapasowy po stronie dojazdu', async () => {
    const map = asciiMap(['s'.repeat(11)], { depots: [depot('fire', 0, 0, 1)] });
    const { dispatch, incidents, pathfinder } = setupSystems(map);
    const inc = incidents.spawn({ templateId: 'officeFire', position: { x: 5, y: 0 } });
    pathfinder.blockTile(5, 0);
    pathfinder.blockTile(6, 0);
    pathfinder.blockTile(7, 0);
    const options = await dispatch.getOptions(inc.id);
    expect(options[0].etaSec).not.toBeNull();
    expect((await dispatch.dispatch('fireTruck-1', inc.id)).ok).toBe(true);
  });
});
