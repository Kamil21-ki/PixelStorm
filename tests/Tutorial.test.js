import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { GameClock } from '../src/core/GameClock.js';
import { Campaign, newCampaignState, validateCampaignState } from '../src/systems/Campaign.js';
import {
  TutorialSystem,
  matchPayload,
  shouldAutoStart,
  validateTutorial,
} from '../src/systems/TutorialSystem.js';
import { placeBubble } from '../src/ui/tutorialModel.js';
import { balance, read } from './support/incidentSetup.js';

const data = read('../../data/tutorial.json');
const upgrades = read('../../data/upgrades.json');
const shiftIds = ['01-szkolenie'];

function setup(tutorialData = data) {
  const bus = new EventEmitter();
  const events = [];
  const emit = bus.emit.bind(bus);
  bus.emit = (name, payload) => {
    events.push([name, payload]);
    return emit(name, payload);
  };
  const clock = new GameClock({ bus });
  const system = new TutorialSystem({ bus, clock, data: tutorialData });
  const steps = () => events.filter(([n]) => n === 'tutorial:step').map(([, p]) => p);
  const last = () => steps().at(-1);
  const finished = () => events.filter(([n]) => n === 'tutorial:finished').map(([, p]) => p.reason);
  return { bus, clock, system, events, last, finished };
}

const fire = { id: 'inc-2', templateId: 'apartmentFire' };
const collision = { id: 'inc-1', templateId: 'trafficCollision' };

// Przechodzi kroki 1-4 tak, jak zrobiłby to gracz.
function playFirstFour({ bus, system }) {
  bus.emit('incident:created', collision);
  system.continue();
  bus.emit('incident:focus', { id: 'inc-1', source: 'list' });
  bus.emit('camera:preview', { id: 'cam-8', open: true });
  bus.emit('unit:dispatched', { unitId: 'u1', incidentId: 'inc-1' });
  system.continue();
  bus.emit('greenwave:activated', { intersectionId: 2 });
}

describe('dane samouczka', () => {
  it('data/tutorial.json jest poprawny i odnosi się do istniejącego dyżuru', () => {
    expect(validateTutorial(data, { shiftIds })).toEqual([]);
  });

  it('kroki z danych: wykryj, kamera, wóz, skrzyżowanie, minigra, ocena', () => {
    expect(data.steps.map((s) => s.id)).toEqual([
      'detect',
      'camera',
      'dispatch',
      'greenwave',
      'minigame',
      'debrief',
    ]);
  });

  it('wykrywa błędy: brak tekstu, pauza bez przycisku, nieznany cel mapy, powtórzone id', () => {
    const bad = {
      shiftId: 'nie-ma',
      steps: [
        { id: 'a', text: '', completeOn: 'x' },
        { id: 'a', text: 'ok', pause: true, completeOn: 'x', mapTarget: 'ksiezyc' },
        { id: 'b', text: 'ok' },
      ],
    };
    const text = validateTutorial(bad, { shiftIds }).join('\n');
    expect(text).toContain('shiftId: nieznany dyżur "nie-ma"');
    expect(text).toContain('steps[0].text');
    expect(text).toContain('powtórzony identyfikator "a"');
    expect(text).toContain('steps[1].pause: pauza wymaga przycisku');
    expect(text).toContain('steps[1].mapTarget');
    expect(text).toContain('steps[2]: krok bez completeOn musi mieć przycisk');
  });
});

describe('dyżur 1 ma skryptowane zdarzenia dla kroków', () => {
  const shift = read('../../data/shifts/01-szkolenie.json');
  it('kolizja wpada szybko i w stałym miejscu, pożar mieszkania zaraz po niej', () => {
    const collisionEv = shift.events.find((e) => e.templateId === 'trafficCollision');
    const fireEv = shift.events.find((e) => e.templateId === 'apartmentFire');
    expect(collisionEv.position).toBeTruthy();
    expect(collisionEv.atSec).toBeLessThanOrEqual(10);
    expect(fireEv.atSec).toBeGreaterThan(collisionEv.atSec);
    expect(fireEv.atSec).toBeLessThan(shift.durationSec / 2);
  });
});

describe('przejścia między krokami', () => {
  it('krok z startOn czeka na zdarzenie i pokazuje się dopiero po nim', () => {
    const { bus, system, last } = setup();
    system.start();
    expect(system.state).toBe('waiting');
    expect(last().phase).toBe('waiting');
    bus.emit('incident:created', collision);
    expect(system.state).toBe('read');
    expect(last()).toMatchObject({ id: 'detect', phase: 'read', button: 'Rozumiem', index: 0 });
  });

  it('przycisk przechodzi do wykonania, zdarzenie kończy krok', () => {
    const { bus, system, last } = setup();
    system.start();
    bus.emit('incident:created', collision);
    system.continue();
    expect(last()).toMatchObject({ id: 'detect', phase: 'do', button: null });
    expect(last().text).toBe(data.steps[0].hint);
    bus.emit('incident:focus', { id: null, source: 'list' }); // zamknięcie panelu nie liczy się
    expect(system.step.id).toBe('detect');
    bus.emit('incident:focus', { id: 'inc-1', source: 'list' });
    expect(last()).toMatchObject({ id: 'camera', phase: 'do' });
  });

  it('warunek match: podgląd kamery liczy się tylko przy otwarciu', () => {
    const { bus, system } = setup();
    system.start();
    bus.emit('incident:created', collision);
    system.continue();
    bus.emit('incident:focus', { id: 'inc-1', source: 'list' });
    bus.emit('camera:preview', { id: 'cam-8', open: false });
    expect(system.step.id).toBe('camera');
    bus.emit('camera:preview', { id: 'cam-8', open: true });
    expect(system.step.id).toBe('dispatch');
  });

  it('czynność wykonana wcześniej od razu zalicza krok', () => {
    const { bus, system } = setup();
    system.start();
    bus.emit('incident:created', collision);
    bus.emit('camera:preview', { id: 'cam-8', open: true }); // w trakcie czytania
    system.continue();
    bus.emit('incident:focus', { id: 'inc-1', source: 'map' });
    expect(system.step.id).toBe('dispatch'); // kamera zaliczona z wyprzedzeniem
  });

  it('pełna ścieżka: pożar uruchamia krok minigry, ocena kończy samouczek', () => {
    const { bus, system, last, finished } = setup();
    system.start();
    playFirstFour({ bus, system });
    expect(system.step.id).toBe('minigame');
    expect(system.state).toBe('waiting');
    bus.emit('incident:created', fire);
    expect(last()).toMatchObject({ id: 'minigame', phase: 'read' });
    system.continue();
    bus.emit('minigame:end', { type: 'firefight', result: 'success' });
    expect(system.step.id).toBe('debrief');
    expect(system.state).toBe('waiting');
    bus.emit('shift:ended', { shiftId: '01-szkolenie' });
    bus.emit('debrief:shown', { shiftId: '01-szkolenie' });
    expect(last()).toMatchObject({ id: 'debrief', phase: 'read', button: 'Zakończ samouczek' });
    system.continue();
    expect(finished()).toEqual(['completed']);
    expect(system.active).toBe(false);
  });

  it('zamknięcie ekranu oceny też kończy samouczek', () => {
    const { bus, system, finished } = setup();
    system.start();
    playFirstFour({ bus, system });
    bus.emit('incident:created', fire);
    system.continue();
    bus.emit('minigame:end', {});
    bus.emit('shift:ended', {});
    bus.emit('debrief:shown', {});
    bus.emit('debrief:closed', {});
    expect(finished()).toEqual(['completed']);
  });

  it('koniec dyżuru w środku samouczka przenosi od razu do kroku z oceną', () => {
    const { bus, system, last, clock } = setup();
    system.start();
    bus.emit('incident:created', collision); // krok 1 czyta, czas stoi
    expect(clock.timeScale).toBe(0);
    bus.emit('shift:ended', {});
    expect(clock.timeScale).toBe(1);
    expect(system.state).toBe('hold');
    expect(last().phase).toBe('waiting');
    bus.emit('debrief:shown', {});
    expect(last()).toMatchObject({ id: 'debrief', phase: 'read' });
  });

  it('krok greenwave kończy też przyjazd wozu (gdy za późno na Zieloną Falę)', () => {
    const { bus, system } = setup();
    system.start();
    bus.emit('incident:created', collision);
    system.continue();
    bus.emit('incident:focus', { id: 'inc-1' });
    bus.emit('camera:preview', { open: true });
    bus.emit('unit:dispatched', {});
    system.continue();
    expect(system.step.id).toBe('greenwave');
    bus.emit('unit:arrived', { unitId: 'u1' });
    expect(system.step.id).toBe('minigame');
  });
});

describe('pauza symulacji', () => {
  it('krok do czytania zatrzymuje czas, "Rozumiem" przywraca poprzednią prędkość', () => {
    const { bus, system, clock, events } = setup();
    clock.setTimeScale(2);
    system.start();
    bus.emit('incident:created', collision);
    expect(clock.timeScale).toBe(0);
    system.continue();
    expect(clock.timeScale).toBe(2);
    expect(events.filter(([n]) => n === 'clock:timescale').map(([, p]) => p.scale)).toEqual([
      2, 0, 2,
    ]);
  });

  it('kroki bez pauzy nie ruszają zegara', () => {
    const { bus, system, clock } = setup();
    system.start();
    bus.emit('incident:created', collision);
    system.continue();
    bus.emit('incident:focus', { id: 'inc-1' }); // krok kamery: bez pauzy
    expect(clock.timeScale).toBe(1);
  });

  it('nie zatrzymuje czasu, gdy trwa minigra (canPause)', () => {
    const { bus, system, clock } = setup();
    system.canPause = () => false;
    system.start();
    bus.emit('incident:created', collision);
    expect(system.state).toBe('read');
    expect(clock.timeScale).toBe(1);
  });

  it('gdy gracz sam wznowi czas w trakcie czytania, "Rozumiem" nie nadpisuje jego wyboru', () => {
    const { bus, system, clock } = setup();
    system.start();
    bus.emit('incident:created', collision);
    clock.setTimeScale(3);
    system.continue();
    expect(clock.timeScale).toBe(3);
  });
});

describe('pominięcie, przerwanie i powtórzenie', () => {
  it('pominięcie kończy samouczek, wznawia czas i przestaje słuchać zdarzeń', () => {
    const { bus, system, clock, finished, last } = setup();
    system.start();
    bus.emit('incident:created', collision);
    expect(clock.timeScale).toBe(0);
    bus.emit('tutorial:skip-request', {});
    expect(finished()).toEqual(['skipped']);
    expect(clock.timeScale).toBe(1);
    const before = last();
    bus.emit('incident:focus', { id: 'inc-1' });
    expect(last()).toBe(before);
    expect(bus.listenerCount('incident:focus')).toBe(0);
  });

  it('żądanie z interfejsu (tutorial:continue-request) działa jak przycisk', () => {
    const { bus, system } = setup();
    system.start();
    bus.emit('incident:created', collision);
    bus.emit('tutorial:continue-request', {});
    expect(system.state).toBe('do');
  });

  it('wyjście do menu w trakcie przerywa bez ukończenia', () => {
    const { bus, system, finished, clock } = setup();
    system.start();
    bus.emit('incident:created', collision);
    bus.emit('ui:menu-request', {});
    expect(finished()).toEqual(['aborted']);
    expect(clock.timeScale).toBe(1);
  });

  it('powtórzenie: ponowny start zaczyna od kroku 1, bez zapamiętanych zdarzeń', () => {
    const { bus, system, finished, last } = setup();
    system.start();
    playFirstFour({ bus, system });
    bus.emit('tutorial:skip-request', {});
    system.start();
    expect(system.step.id).toBe('detect');
    expect(system.state).toBe('waiting');
    bus.emit('incident:created', collision);
    expect(last()).toMatchObject({ id: 'detect', phase: 'read' });
    expect(finished()).toEqual(['skipped']);
    expect(bus.listenerCount('tutorial:skip-request')).toBe(1); // bez podwójnych nasłuchów
  });
});

describe('zapis ukończenia w kampanii', () => {
  const budgetCfg = balance.scoring.budget;
  const make = (state) => {
    const saved = [];
    const campaign = new Campaign({
      state,
      catalog: upgrades,
      budgetCfg,
      onChange: (s) => saved.push(JSON.stringify(s)),
    });
    return { campaign, saved };
  };

  it('nowa kampania nie ma ukończonego samouczka; completeTutorial zapisuje raz', () => {
    const { campaign, saved } = make(newCampaignState(budgetCfg));
    expect(campaign.tutorialDone).toBe(false);
    campaign.completeTutorial();
    campaign.completeTutorial();
    expect(campaign.tutorialDone).toBe(true);
    expect(saved).toHaveLength(1);
    expect(JSON.parse(saved[0]).tutorialDone).toBe(true);
  });

  it('stary zapis bez pola jest poprawny i traktowany jako "jeszcze nie"', () => {
    const old = { budget: 100, progress: {}, upgrades: [], cameras: [] };
    expect(validateCampaignState(old)).toBeNull();
    expect(make(old).campaign.tutorialDone).toBe(false);
    expect(validateCampaignState({ ...old, tutorialDone: 'tak' })).toMatch(/tutorialDone/);
  });
});

describe('automatyczny start', () => {
  const base = { tutorial: data, shiftId: '01-szkolenie', tutorialDone: false };
  it('tylko na dyżurze 1, dopóki niezakończony i nieukończony przez gracza', () => {
    expect(shouldAutoStart({ ...base, shiftCompleted: false })).toBe(true);
    expect(shouldAutoStart({ ...base, shiftId: '02-rutyna', shiftCompleted: false })).toBe(false);
    expect(shouldAutoStart({ ...base, tutorialDone: true, shiftCompleted: false })).toBe(false);
    expect(shouldAutoStart({ ...base, shiftCompleted: true })).toBe(false);
  });
});

describe('dopasowanie payloadu i położenie dymka', () => {
  it('matchPayload: równość i $present', () => {
    expect(matchPayload({ a: 1 }, undefined)).toBe(true);
    expect(matchPayload({ a: 1 }, { a: 1 })).toBe(true);
    expect(matchPayload({ a: 2 }, { a: 1 })).toBe(false);
    expect(matchPayload({ id: null }, { id: '$present' })).toBe(false);
    expect(matchPayload({ id: 'x' }, { id: '$present' })).toBe(true);
    expect(matchPayload(undefined, { id: '$present' })).toBe(false);
  });

  const viewport = { width: 1000, height: 600 };
  const size = { width: 300, height: 120 };
  const opts = { size, viewport, anchor: 'bottom-right', gap: 10, margin: 12 };

  it('bez celu: w rogu zadanym przez anchor', () => {
    expect(placeBubble({ ...opts, target: null })).toEqual({ left: 688, top: 468 });
    expect(placeBubble({ ...opts, target: null, anchor: 'top-left' })).toEqual({
      left: 12,
      top: 12,
    });
  });

  it('obok celu, nigdy na nim', () => {
    const target = { left: 100, top: 200, width: 200, height: 100 };
    const pos = placeBubble({ ...opts, target });
    expect(pos.left).toBe(310); // po prawej od celu
    const near = { left: 600, top: 200, width: 380, height: 100 };
    const p2 = placeBubble({ ...opts, target: near });
    const overlap =
      p2.left < near.left + near.width &&
      near.left < p2.left + size.width &&
      p2.top < near.top + near.height &&
      near.top < p2.top + size.height;
    expect(overlap).toBe(false);
  });

  it('cel zajmujący cały ekran: dymek w rogu', () => {
    const target = { left: 0, top: 0, width: 1000, height: 600 };
    expect(placeBubble({ ...opts, target })).toEqual({ left: 688, top: 468 });
  });
});
