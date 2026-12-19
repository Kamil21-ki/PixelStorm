import { describe, expect, it } from 'vitest';
import { EscalationSystem } from '../src/systems/EscalationSystem.js';
import { SensorSystem } from '../src/systems/SensorSystem.js';
import { balance, setupZones } from './support/zonesSetup.js';

const cfg = balance.sensors;

function setup(events = []) {
  let sensors;
  const env = setupZones({ onTick: () => sensors.update() });
  sensors = new SensorSystem({
    zones: env.zones,
    incidents: env.incidents,
    bus: env.bus,
    cfg,
    events,
  });
  const escalation = new EscalationSystem({ incidents: env.incidents, bus: env.bus });
  return { ...env, sensors, escalation };
}

const resolve = (incidents, inc, outcome) => {
  inc.assignUnit('u1', 'fire');
  inc.unitArrived('u1');
  incidents.close(inc, outcome);
};

describe('czujnik żółty', () => {
  it('tworzy zgłoszenie ostrzegawcze z dokładną lokalizacją i oknem reakcji z balansu', () => {
    const { sensors, tick, incidents, named } = setup([
      { atSec: 3, sensorId: 'ind-gas-1', level: 'yellow' },
    ]);
    tick(2);
    expect(sensors.get('ind-gas-1').state).toBe('green');
    tick(2);
    const s = sensors.get('ind-gas-1');
    const inc = incidents.get(s.incidentId);
    expect(s.state).toBe('yellow');
    expect(inc.templateId).toBe('sensorAlert');
    expect(inc.sensorId).toBe('ind-gas-1');
    expect(inc.state).toBe('detected');
    expect(inc.position).toEqual({ x: 12, y: 17 });
    expect(inc.timeLimitSec).toBe(cfg.alertWarnWindowSec);
    expect(named('sensor:state')[0]).toMatchObject({ sensorId: 'ind-gas-1', state: 'yellow' });
  });

  it('szybka reakcja zapobiega katastrofie: czujnik wraca do zielonego, brak czerwonego', () => {
    const { sensors, tick, incidents, named } = setup([
      { atSec: 1, sensorId: 'ind-gas-1', level: 'yellow' },
    ]);
    tick(2);
    resolve(incidents, incidents.get(sensors.get('ind-gas-1').incidentId), 'success');
    expect(sensors.get('ind-gas-1').state).toBe('green');
    expect(named('sensor:prevented')).toHaveLength(1);
    tick(cfg.alertWarnWindowSec + 5);
    expect(incidents.incidents).toHaveLength(1);
  });

  it('zignorowany po oknie reakcji zmienia się w czerwony i tworzy właściwe zgłoszenie', () => {
    const { sensors, tick, incidents, named } = setup([
      { atSec: 1, sensorId: 'ind-gas-1', level: 'yellow' },
    ]);
    tick(cfg.alertWarnWindowSec + 3);
    const s = sensors.get('ind-gas-1');
    expect(s.state).toBe('red');
    const red = incidents.get(s.incidentId);
    expect(red.templateId).toBe('industrialFire');
    expect(red.state).toBe('detected');
    expect(named('sensor:state').map((p) => p.state)).toEqual(['yellow', 'red']);
  });

  it('dyżur czeka na rozstrzygnięcie żółtego alarmu', () => {
    const { sensors, tick } = setup([{ atSec: 1, sensorId: 'ind-gas-1', level: 'yellow' }]);
    expect(sensors.hasPending).toBe(true);
    tick(2);
    expect(sensors.pending).toHaveLength(0);
    expect(sensors.hasPending).toBe(true);
  });
});

describe('czujnik czerwony', () => {
  const red = () => setup([{ atSec: 1, sensorId: 'ind-gas-2', level: 'red' }]);

  it('od razu tworzy zgłoszenie z szablonu czujnika i przyspiesza eskalację', () => {
    const { sensors, tick, incidents } = red();
    tick(2);
    const inc = incidents.get(sensors.get('ind-gas-2').incidentId);
    expect(inc.templateId).toBe('chemicalSpill');
    expect(inc.escalationScale).toBe(cfg.redEscalationScale);
  });

  it('eskaluje wcześniej niż zwykłe zgłoszenie tego typu', () => {
    const { sensors, tick, incidents, escalation } = red();
    tick(2);
    const inc = incidents.get(sensors.get('ind-gas-2').incidentId);
    const normal = incidents.spawn({ templateId: 'chemicalSpill' });
    const first = incidents.templates.chemicalSpill.escalation.thresholdsSec[0];
    const fast = Math.ceil(first * cfg.redEscalationScale);
    expect(fast).toBeLessThan(first);
    tick(fast);
    escalation.update();
    expect(inc.escalationLevel).toBe(1);
    expect(normal.escalationLevel).toBe(0);
  });

  it('szybka reakcja przywraca normalne tempo eskalacji, spóźniona nie', () => {
    const fast = red();
    fast.tick(2);
    const a = fast.incidents.get(fast.sensors.get('ind-gas-2').incidentId);
    fast.tick(cfg.fastReactionSec - 5);
    fast.bus.emit('unit:dispatched', { unitId: 'u1', incidentId: a.id });
    expect(a.escalationScale).toBe(1);
    expect(fast.named('sensor:fast-reaction')).toHaveLength(1);

    const slow = red();
    slow.tick(2);
    const b = slow.incidents.get(slow.sensors.get('ind-gas-2').incidentId);
    slow.tick(cfg.fastReactionSec + 5);
    slow.bus.emit('unit:dispatched', { unitId: 'u1', incidentId: b.id });
    expect(b.escalationScale).toBe(cfg.redEscalationScale);
  });
});

describe('ostrzeżenie obecnych', () => {
  it('ratuje część osób ze strefy, tylko raz', () => {
    const { sensors, tick, incidents, zones } = setup([
      { atSec: 1, sensorId: 'tun-smoke-1', level: 'yellow' },
    ]);
    tick(2);
    const id = sensors.get('tun-smoke-1').incidentId;
    const expected = Math.round(zones.zone('tunnel-east').occupants * cfg.warnSavedFraction);
    expect(sensors.warn(id)).toEqual({ ok: true, saved: expected });
    expect(incidents.get(id).peopleSaved).toBe(expected);
    expect(sensors.warn(id)).toEqual({ ok: false, reason: 'alreadyWarned' });
    expect(sensors.warn('inc-999')).toEqual({ ok: false, reason: 'notSensor' });
  });

  it('wydłuża czas na czerwone zgłoszenie, gdy ostrzeżono jeszcze przy żółtym', () => {
    const { sensors, tick, incidents } = setup([
      { atSec: 1, sensorId: 'ind-gas-1', level: 'yellow' },
    ]);
    tick(2);
    sensors.warn(sensors.get('ind-gas-1').incidentId);
    tick(cfg.alertWarnWindowSec + 3);
    const red = incidents.get(sensors.get('ind-gas-1').incidentId);
    const base = incidents.templates.industrialFire.timeLimitSec;
    expect(red.timeLimitSec).toBe(base * cfg.warnedTimeLimitMultiplier);
  });
});
