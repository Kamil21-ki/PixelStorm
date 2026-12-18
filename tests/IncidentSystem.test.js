import { describe, expect, it } from 'vitest';
import { CityMap } from '../src/world/CityMap.js';
import { asciiMap } from './support/asciiMap.js';
import { FRAME_MS, incidentData, read, setupSystems } from './support/incidentSetup.js';

const cityMap = () => CityMap.fromTiled(read('../../assets/maps/test-city.tmj'), 'test-city.tmj');
const names = (events) => events.map(([n]) => n);

// Generator LCG - powtarzalne "losowe" wartości.
const lcg =
  (seed = 1) =>
  () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };

describe('IncidentSystem', () => {
  it('spawn emituje incident:created ze stanem reported', () => {
    const { incidents, events } = setupSystems(asciiMap(['sssss']));
    const inc = incidents.spawn({ templateId: 'trafficCollision', position: { x: 2, y: 0 } });
    expect(inc.state).toBe('reported');
    expect(events).toEqual([
      [
        'incident:created',
        expect.objectContaining({
          id: inc.id,
          type: 'collision',
          templateId: 'trafficCollision',
          position: { x: 2, y: 0 },
          severity: inc.severity,
        }),
      ],
    ]);
  });

  it('losowe zgłoszenie trafia w budynek / drogę dozwolonej dzielnicy', () => {
    const map = cityMap();
    const { incidents } = setupSystems(map, { rng: lcg(7) });
    for (let i = 0; i < 40; i++) {
      const inc = incidents.spawn();
      const t = incidentData.templates[inc.templateId];
      const { x, y } = inc.position;
      if (t.placement === 'road') expect(map.getRoad(x, y)).not.toBeNull();
      else expect(map.getBuilding(x, y)).not.toBeNull();
      if (t.districts) expect(t.districts).toContain(inc.districtId);
    }
  });

  it('harmonogram tworzy zgłoszenia o czasie gry', () => {
    const schedule = [
      { atSec: 2, templateId: 'trafficCollision', position: { x: 1, y: 0 } },
      { atSec: 1, templateId: 'chemicalSpill', position: { x: 3, y: 0 } },
    ];
    const { incidents } = setupSystems(asciiMap(['sssss']), { schedule });
    incidents.update(900);
    expect(incidents.incidents).toHaveLength(0);
    incidents.update(200);
    expect(incidents.incidents.map((i) => i.templateId)).toEqual(['chemicalSpill']);
    incidents.update(1000);
    expect(incidents.incidents).toHaveLength(2);
  });

  it('losowe pojawianie się według interwału i limitu aktywnych', () => {
    // tylko kolizje (droga) - mapa ASCII nie ma budynków
    const data = {
      types: incidentData.types,
      templates: { c: incidentData.templates.trafficCollision },
    };
    const { incidents } = setupSystems(asciiMap(['sssss']), {
      rng: () => 0.5, // jitter = 0
      incidentBalance: { randomSpawn: true, spawnIntervalSec: 10, maxActive: 2 },
      data,
    });
    incidents.update(9900);
    expect(incidents.incidents).toHaveLength(0);
    incidents.update(200);
    expect(incidents.incidents).toHaveLength(1);
    incidents.update(10000);
    incidents.update(10000);
    expect(incidents.active()).toHaveLength(2);
  });

  it('bez dojazdu w limicie czasu: failed + incident:resolved (timeout)', () => {
    const { incidents, events } = setupSystems(asciiMap(['sssss']));
    const inc = incidents.spawn({ templateId: 'trafficCollision', position: { x: 2, y: 0 } });
    incidents.update((inc.timeLimitSec - 1) * 1000);
    expect(inc.state).toBe('reported');
    incidents.update(1000);
    expect(inc.state).toBe('failed');
    expect(names(events)).toEqual(['incident:created', 'incident:updated', 'incident:resolved']);
    expect(events.at(-1)[1]).toEqual({
      id: inc.id,
      outcome: 'timeout',
      elapsedSec: inc.timeLimitSec,
    });
  });

  it('na miejscu: po czasie działań resolved (success)', () => {
    const { incidents, events, clock } = setupSystems(asciiMap(['sssss']));
    const inc = incidents.spawn({ templateId: 'officeFire', position: { x: 2, y: 0 } });
    inc.assignUnit('fireTruck-1', 'fire');
    inc.unitArrived('fireTruck-1');
    const steps = Math.ceil((incidents.balance.onSceneResolveSec * 1000) / FRAME_MS) + 1;
    for (let i = 0; i < steps; i++) incidents.update(FRAME_MS);
    expect(inc.state).toBe('resolved');
    expect(events.at(-1)[1]).toMatchObject({ id: inc.id, outcome: 'success' });
    expect(clock.timeScale).toBe(1);
  });
});
