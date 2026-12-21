import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { Telemetry, csvField, telemetryFileName, toCsv } from '../src/systems/Telemetry.js';

const cfg = { csvDelimiter: ';', decimals: 1 };

function setup() {
  const bus = new EventEmitter();
  let t = 0;
  const telemetry = new Telemetry({ bus, cfg, shiftId: '01-test', now: () => t });
  return { bus, telemetry, at: (sec) => (t = sec) };
}

describe('Telemetry', () => {
  it('liczy czas reakcji od zgłoszenia do pierwszego wozu i straty', () => {
    const { bus, telemetry, at } = setup();
    at(10);
    bus.emit('incident:created', { id: 'inc-1', type: 'fire', templateId: 'x', severity: 2 });
    at(25.5);
    bus.emit('unit:dispatched', { unitId: 'u1', incidentId: 'inc-1' });
    at(30);
    bus.emit('unit:dispatched', { unitId: 'u2', incidentId: 'inc-1' });
    bus.emit('incident:escalated', { id: 'inc-1', severity: 3 });
    at(60);
    bus.emit('incident:resolved', { id: 'inc-1', outcome: 'timeout' });
    const [row] = telemetry.incidentRows();
    expect(row.reactionSec).toBeCloseTo(15.5);
    expect(row).toMatchObject({ unitsSent: 2, escalations: 1, severityEnd: 3, lost: 1 });
  });

  it('zapisuje wynik minigry i uratowanych', () => {
    const { bus, telemetry, at } = setup();
    bus.emit('incident:created', { id: 'inc-1', type: 'fire', templateId: 'x', severity: 1 });
    at(5);
    bus.emit('minigame:start', { type: 'firefight', incidentId: 'inc-1' });
    at(20);
    bus.emit('minigame:end', {
      type: 'firefight',
      incidentId: 'inc-1',
      result: {
        success: true,
        score: 0.8,
        timeUsed: 15,
        penaltyTotal: 8,
        applied: { peopleSaved: 3 },
      },
    });
    expect(telemetry.minigames[0]).toMatchObject({
      startSec: 5,
      endSec: 20,
      success: true,
      score: 0.8,
    });
    expect(telemetry.incidentRows()[0].peopleSaved).toBe(3);
  });

  it('otwarte zgłoszenie na koniec dyżuru liczy się jako strata', () => {
    const { bus, telemetry } = setup();
    bus.emit('incident:created', { id: 'inc-1', type: 'fire', templateId: 'x', severity: 1 });
    telemetry.syncFrom([{ id: 'inc-1', infrastructureLoss: 2, peopleSaved: 0 }]);
    expect(telemetry.incidentRows()[0]).toMatchObject({ lost: 1, infrastructureLoss: 2 });
  });
});

describe('CSV', () => {
  it('escapuje separator, cudzysłów i nową linię; liczby z przecinkiem dziesiętnym', () => {
    expect(csvField('a;b', ';', 1)).toBe('"a;b"');
    expect(csvField('mówi "tak"', ';', 1)).toBe('"mówi ""tak"""');
    expect(csvField(3.14159, ';', 1)).toBe('3,1');
    expect(csvField(null, ';', 1)).toBe('');
  });

  it('nagłówek i wiersze rozdzielone CRLF', () => {
    expect(toCsv(['a', 'b'], [{ a: 1, b: 'x' }], cfg)).toBe('a;b\r\n1;x\r\n');
  });

  it('nazwa pliku bez niedozwolonych znaków', () => {
    expect(telemetryFileName('01 szk/olenie', '2026-12-19T10:00:00.000Z', 'incidents')).toBe(
      '01-szk-olenie_2026-12-19T10-00-00-000Z_incidents.csv',
    );
  });
});
