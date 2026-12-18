import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Incident, validateTemplates } from '../src/entities/Incident.js';

const data = JSON.parse(readFileSync(new URL('../data/incidents.json', import.meta.url), 'utf8'));
const bounds = { width: 40, height: 30 };
// Deterministyczny generator z listy wartości (cyklicznie).
const seq = (...values) => {
  let i = 0;
  return () => values[i++ % values.length];
};

const make = (templateId, rng = seq(0.5)) =>
  Incident.fromTemplate({
    id: 'inc-1',
    templateId,
    template: data.templates[templateId],
    position: { x: 20, y: 15 },
    districtId: 'residential',
    nowSec: 0,
    rng,
    bounds,
  });

describe('Incident', () => {
  it('dane z incidents.json są poprawne', () => {
    expect(() => validateTemplates(data)).not.toThrow();
  });

  it('błąd szablonu wskazuje szablon i pole', () => {
    const bad = {
      types: data.types,
      templates: { x: { ...data.templates.officeFire, type: 'flood' } },
    };
    expect(() => validateTemplates(bad)).toThrow(/szablon "x", pole "type"/);
  });

  it('pełny cykl: reported -> detected -> dispatched -> onScene -> resolved', () => {
    const inc = make('officeFire');
    expect(inc.state).toBe('reported');
    expect(inc.detect()).toBe(true);
    expect(inc.state).toBe('detected');
    expect(inc.assignUnit('fireTruck-1', 'fire')).toBe(true);
    expect(inc.state).toBe('dispatched');
    expect(inc.unitArrived('fireTruck-1')).toBe(true);
    expect(inc.state).toBe('onScene');
    expect(inc.close('success', 10)).toBe(true);
    expect(inc.state).toBe('resolved');
    expect(inc.isClosed).toBe(true);
  });

  it('można wysłać bez wykrycia; timeout kończy jako failed', () => {
    const inc = make('trafficCollision');
    expect(inc.assignUnit('policeCar-1', 'police')).toBe(true);
    expect(inc.state).toBe('dispatched');
    expect(inc.close('timeout', 5)).toBe(true);
    expect(inc.state).toBe('failed');
    expect(inc.outcome).toBe('timeout');
  });

  it('odrzuca niedozwolone przejścia', () => {
    const inc = make('officeFire');
    expect(inc.transition('onScene')).toBe(false);
    expect(inc.close('success', 0)).toBe(false); // reported -> resolved
    expect(inc.unitArrived('nieprzypisany')).toBe(false);
    inc.assignUnit('a', 'fire');
    expect(inc.detect()).toBe(false); // dispatched -> detected
    inc.close('failed', 0);
    expect(inc.assignUnit('b', 'fire')).toBe(false);
    expect(inc.transition('reported')).toBe(false);
  });

  it('kolejna jednostka nie cofa stanu, ta sama nie jest przypisana dwa razy', () => {
    const inc = make('apartmentFire');
    inc.assignUnit('fireTruck-1', 'fire');
    inc.unitArrived('fireTruck-1');
    expect(inc.assignUnit('ambulance-1', 'ambulance')).toBe(true);
    expect(inc.assignUnit('ambulance-1', 'ambulance')).toBe(false);
    expect(inc.state).toBe('onScene');
  });

  it('lokalizacja przybliżona: zgłoszony środek w promieniu, wykrycie ją doprecyzowuje', () => {
    for (const r of [0, 0.3, 0.7, 0.99]) {
      const inc = make('apartmentFire', seq(r, 0.99));
      const { x, y } = inc.reportedPosition;
      expect(inc.accuracy).toBe('approximate');
      expect(Math.hypot(x - 20, y - 15)).toBeLessThanOrEqual(inc.radiusTiles + 1);
      expect(inc.knownPosition).toEqual(inc.reportedPosition);
      inc.detect();
      expect(inc.knownPosition).toEqual({ x: 20, y: 15 });
    }
  });

  it('powaga z zakresu szablonu, ukryte atrybuty losowane i nieujawnione', () => {
    const t = data.templates.trafficCollision;
    const low = make('trafficCollision', seq(0));
    const high = make('trafficCollision', seq(0.999));
    expect(low.severity).toBe(t.severity.min);
    expect(high.severity).toBe(t.severity.max);
    expect(low.hiddenAttributes.map((a) => a.id)).toEqual(['trappedDriver', 'fuelLeak']);
    expect(high.hiddenAttributes).toEqual([]);
    expect(low.hiddenAttributes.every((a) => !a.revealed)).toBe(true);
    expect(low.revealAttribute('fuelLeak')).toBe(true);
    expect(low.revealAttribute('fuelLeak')).toBe(false);
  });
});
