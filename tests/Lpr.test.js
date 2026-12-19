import { describe, expect, it } from 'vitest';
import { LprSystem } from '../src/systems/LprSystem.js';
import { balance, setupZones } from './support/zonesSetup.js';

const cfg = balance.lpr;
// Prosta trasa y=14 od x=30 do x=9 oraz pożar przy trasie (13,17).
const route = Array.from({ length: 22 }, (_, i) => ({ x: 30 - i, y: 14 }));
const truck = {
  id: 'veh-haz-1',
  plate: 'WX 7741K',
  label: 'Cysterna ADR',
  cargo: 'hazmat',
  startSec: 0,
  from: route[0],
  to: route.at(-1),
  route,
};
const camera = { id: 'cam-1' };

function setup({ enabled = true, seen = true, vehicles = [truck] } = {}) {
  let lpr;
  const env = setupZones({ onTick: () => lpr.update() });
  lpr = new LprSystem({
    incidents: env.incidents,
    bus: env.bus,
    cfg,
    cameras: { cameraSeeing: () => (seen ? camera : null) },
    vehicles: JSON.parse(JSON.stringify(vehicles)),
    enabled,
  });
  const fire = env.incidents.spawn({ templateId: 'industrialFire', position: { x: 13, y: 17 } });
  return { ...env, lpr, fire };
}

const dur = Math.ceil(route.length / cfg.tilesPerSec);

describe('LPR: odczyty', () => {
  it('z modułem kamery zapisują ślad pojazdu i zgłaszają odczyt tablicy', () => {
    const { lpr, tick, named } = setup();
    tick(10);
    const v = lpr.get('veh-haz-1');
    expect(v.track.length).toBeGreaterThan(0);
    expect(named('lpr:sighted')[0]).toMatchObject({ plate: 'WX 7741K', cargo: 'hazmat' });
    expect(lpr.visible()).toHaveLength(1);
  });

  it('bez modułu LPR nic nie widać', () => {
    const { lpr, tick, named } = setup({ enabled: false });
    tick(10);
    expect(named('lpr:sighted')).toHaveLength(0);
    expect(lpr.visible()).toEqual([]);
  });

  it('pojazd poza zasięgiem kamer nie zostawia śladu', () => {
    const { lpr, tick } = setup({ seen: false });
    tick(10);
    expect(lpr.get('veh-haz-1').track).toEqual([]);
    expect(lpr.warn('veh-haz-1')).toEqual({ ok: false, reason: 'notTracked' });
  });

  it('cooldown ogranicza liczbę odczytów', () => {
    const { lpr, tick } = setup();
    tick(cfg.sightingCooldownSec * 2 + 1);
    expect(lpr.get('veh-haz-1').track.length).toBeLessThanOrEqual(3);
  });
});

describe('LPR: pojazd z materiałami niebezpiecznymi i pożar', () => {
  it('ostrzega o zbliżaniu się do pożaru najwyżej raz', () => {
    const { tick, named, fire } = setup();
    tick(dur);
    const warned = named('lpr:hazmat-approaching');
    expect(warned).toHaveLength(1);
    expect(warned[0]).toMatchObject({ incidentId: fire.id });
    expect(warned[0].etaSec).toBeLessThanOrEqual(cfg.warnLeadSec);
  });

  it('ostrzeżone służby zawracają pojazd: brak zdarzenia wtórnego', () => {
    const { lpr, tick, named, incidents } = setup();
    tick(8);
    expect(lpr.warn('veh-haz-1')).toEqual({ ok: true });
    tick(dur);
    expect(named('lpr:warned')).toHaveLength(1);
    expect(named('lpr:hazmat-arrived')).toHaveLength(0);
    expect(incidents.active().some((i) => i.templateId === cfg.consequenceTemplateId)).toBe(false);
  });

  it('bez ostrzeżenia pojazd dojeżdża i wywołuje zdarzenie wtórne przy pożarze', () => {
    const { tick, named, incidents, fire } = setup();
    tick(dur);
    const [arrived] = named('lpr:hazmat-arrived');
    expect(arrived.incidentId).toBe(fire.id);
    const consequence = incidents.get(arrived.consequenceId);
    expect(consequence.templateId).toBe(cfg.consequenceTemplateId);
    expect(consequence.parentId).toBe(fire.id);
  });

  it('bez LPR skutek i tak następuje, ale gracz nie ma jak ostrzec', () => {
    const { lpr, tick, named } = setup({ enabled: false });
    expect(lpr.warn('veh-haz-1')).toEqual({ ok: false, reason: 'noLpr' });
    tick(dur);
    expect(named('lpr:hazmat-approaching')).toHaveLength(0);
    expect(named('lpr:hazmat-arrived')).toHaveLength(1);
  });

  it('opanowany pożar nie jest już celem: pojazd przejeżdża bez skutków', () => {
    const { tick, named, incidents, fire } = setup();
    fire.assignUnit('u1', 'fire');
    fire.unitArrived('u1');
    incidents.close(fire, 'success');
    tick(dur);
    expect(named('lpr:hazmat-arrived')).toHaveLength(0);
  });

  it('zwykły pojazd nie wywołuje skutków i nie da się go "ostrzec"', () => {
    const civil = { ...truck, id: 'veh-civ-1', cargo: 'civil' };
    const { lpr, tick, named } = setup({ vehicles: [civil] });
    tick(8);
    expect(lpr.warn('veh-civ-1')).toEqual({ ok: false, reason: 'notHazmat' });
    tick(dur);
    expect(named('lpr:hazmat-arrived')).toHaveLength(0);
  });

  it('pojazd czeka do startSec i blokuje koniec dyżuru, póki jedzie', () => {
    const { lpr, tick } = setup({ vehicles: [{ ...truck, startSec: 5 }] });
    expect(lpr.get('veh-haz-1').status).toBe('waiting');
    tick(3);
    expect(lpr.hasPending).toBe(true);
    tick(dur + 6);
    expect(['arrived', 'diverted']).toContain(lpr.get('veh-haz-1').status);
  });
});
