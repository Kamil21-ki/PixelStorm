import { describe, expect, it } from 'vitest';
import { CameraSystem } from '../src/systems/CameraSystem.js';
import { EscalationSystem } from '../src/systems/EscalationSystem.js';
import { HazardSystem } from '../src/systems/HazardSystem.js';
import { validateTemplates } from '../src/entities/Incident.js';
import { asciiMap } from './support/asciiMap.js';
import { balance, incidentData, read, setupSystems } from './support/incidentSetup.js';

const names = (events, name) => events.filter(([n]) => n === name).map(([, p]) => p);

describe('EscalationSystem', () => {
  const thresholds = incidentData.templates.officeFire.escalation.thresholdsSec;

  function setup() {
    const sys = setupSystems(asciiMap(['BBB']));
    const escalation = new EscalationSystem({ incidents: sys.incidents, bus: sys.bus });
    const inc = sys.incidents.spawn({ templateId: 'officeFire', position: { x: 0, y: 0 } });
    inc.severity = 2;
    const advance = (sec) => {
      sys.incidents.update(sec * 1000);
      escalation.update();
    };
    return { ...sys, inc, advance };
  }

  it('podnosi powagę po przekroczeniu progów, gdy nikt nie jest na miejscu', () => {
    const { inc, advance, events } = setup();
    advance(thresholds[0] - 1);
    expect(inc.severity).toBe(2);
    advance(2);
    expect(inc.severity).toBe(3);
    advance(thresholds[1] - thresholds[0]);
    expect(inc.severity).toBe(4);
    expect(names(events, 'incident:escalated')).toEqual([
      expect.objectContaining({ id: inc.id, severity: 3, previous: 2, reason: 'no-unit-on-scene' }),
      expect.objectContaining({ id: inc.id, severity: 4, previous: 3 }),
    ]);
  });

  it('nie przekracza maksymalnej powagi', () => {
    const { inc, advance } = setup();
    advance(thresholds.at(-1) + 1);
    expect(inc.severity).toBe(5);
  });

  it('wstrzymuje eskalację, gdy jednostka jest na miejscu', () => {
    const { inc, advance, events } = setup();
    inc.assignUnit('fire-1', 'fire');
    inc.unitArrived('fire-1');
    advance(thresholds.at(-1) + 1);
    expect(inc.severity).toBe(2);
    expect(names(events, 'incident:escalated')).toEqual([]);
  });

  it('wszystkie szablony mają progi (walidacja danych)', () => {
    expect(() => validateTemplates(incidentData)).not.toThrow();
    const bad = structuredClone(incidentData);
    bad.templates.officeFire.escalation.thresholdsSec = [50, 20];
    expect(() => validateTemplates(bad)).toThrow(/escalation\.thresholdsSec/);
  });
});

describe('HazardSystem: kolizje blokują drogę', () => {
  function setup(radius = 0) {
    const map = asciiMap(['sssss']);
    const sys = setupSystems(map);
    new HazardSystem({
      incidents: sys.incidents,
      pathfinder: sys.pathfinder,
      map,
      bus: sys.bus,
      balance: { blockRadiusTiles: radius },
    });
    const crash = (x = 2) =>
      sys.incidents.spawn({ templateId: 'trafficCollision', position: { x, y: 0 } });
    return { ...sys, crash };
  }

  it('blokuje kafel drogi do czasu rozwiązania zgłoszenia', () => {
    const { crash, pathfinder, incidents, events } = setup();
    const inc = crash();
    expect(pathfinder.isBlocked(2, 0)).toBe(true);
    expect(names(events, 'map:tile-blocked')).toEqual([{ x: 2, y: 0 }]);
    incidents.close(inc, 'timeout');
    expect(pathfinder.isBlocked(2, 0)).toBe(false);
    expect(names(events, 'map:tile-unblocked')).toEqual([{ x: 2, y: 0 }]);
  });

  it('uwzględnia promień blokady', () => {
    const { crash, pathfinder } = setup(1);
    crash();
    expect([1, 2, 3].every((x) => pathfinder.isBlocked(x, 0))).toBe(true);
    expect(pathfinder.isBlocked(4, 0)).toBe(false);
  });

  it('dwa zgłoszenia na jednym kaflu: blokada znika po zamknięciu obu', () => {
    const { crash, pathfinder, incidents } = setup();
    const [a, b] = [crash(), crash()];
    incidents.close(a, 'timeout');
    expect(pathfinder.isBlocked(2, 0)).toBe(true);
    incidents.close(b, 'timeout');
    expect(pathfinder.isBlocked(2, 0)).toBe(false);
  });

  it('wóz nie znajdzie trasy przez zablokowany kafel', async () => {
    const { crash, pathfinder } = setup();
    expect(await pathfinder.findPath({ x: 0, y: 0 }, { x: 4, y: 0 })).not.toBeNull();
    crash();
    expect(await pathfinder.findPath({ x: 0, y: 0 }, { x: 4, y: 0 })).toBeNull();
  });

  it('zgłoszenie bez blocksRoad nie blokuje drogi', () => {
    const { incidents, pathfinder } = setup();
    incidents.spawn({ templateId: 'chemicalSpill', position: { x: 2, y: 0 } });
    expect(pathfinder.isBlocked(2, 0)).toBe(false);
  });
});

describe('Ukryte atrybuty', () => {
  function setup(rng = () => 0) {
    const sys = setupSystems(asciiMap(['sssss']), { rng });
    const inc = sys.incidents.spawn({ templateId: 'trafficCollision', position: { x: 2, y: 0 } });
    return { ...sys, inc };
  }

  it('służby są szacunkowe do czasu ujawnienia atrybutu', () => {
    const { inc } = setup();
    expect(inc.servicesAreEstimate).toBe(true);
    expect(inc.knownServices.sort()).toEqual(['ambulance', 'police']);
    expect(inc.requiredServices.sort()).toEqual(['ambulance', 'fire', 'police']);
  });

  it('ujawnienie atrybutu uzupełnia wymagane służby i emituje zdarzenie', () => {
    const { inc, incidents, events } = setup();
    expect(incidents.revealAttribute(inc.id, 'fuelLeak', 'cam-1')).toBe(true);
    expect(incidents.revealAttribute(inc.id, 'fuelLeak', 'cam-1')).toBe(false);
    expect(inc.knownServices).toContain('fire');
    expect(names(events, 'incident:attribute-revealed')).toEqual([
      { id: inc.id, attributeId: 'fuelLeak', source: 'cam-1' },
    ]);
    incidents.revealAttribute(inc.id, 'trappedDriver', 'scanner');
    expect(inc.servicesAreEstimate).toBe(false);
  });

  it('otwarty podgląd kamery ujawnia atrybuty zdarzeń w jej polu widzenia', () => {
    const map = {
      ...asciiMap(['sssssssssss']),
      cameraSlots: [{ id: 1, tile: { x: 0, y: 0 } }],
    };
    const sys = setupSystems(map, { rng: () => 0 });
    const cameras = new CameraSystem({
      cameraData: read('../../data/cameras.json'),
      map,
      incidents: sys.incidents,
      bus: sys.bus,
    });
    cameras.cameras[0].directionDeg = 0;
    const inc = sys.incidents.spawn({ templateId: 'trafficCollision', position: { x: 3, y: 0 } });
    expect(cameras.revealThroughPreviews([])).toBe(0);
    expect(cameras.revealThroughPreviews([cameras.cameras[0].id])).toBe(2);
    expect(inc.servicesAreEstimate).toBe(false);
  });

  it('balans pożarów jest kompletny', () => {
    for (const f of [
      'tickSec',
      'baseSpreadChance',
      'intensityFactor',
      'roadJumpFactor',
      'maxEmitters',
    ]) {
      expect(balance.fire[f]).toBeDefined();
    }
  });
});
