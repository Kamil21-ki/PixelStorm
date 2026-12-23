import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creditsLines, parseCreditsAssets, summarizeAi } from '../src/core/credits.js';
import { createBridgeAdapter, createSaveAdapter } from '../src/platform/storage.js';
import { Campaign, newCampaignState } from '../src/systems/Campaign.js';
import {
  MENU_IDS,
  continueTarget,
  formatClock,
  mainMenuItems,
} from '../src/scenes/mainMenuModel.js';
import { ShiftProgress } from '../src/systems/ShiftProgress.js';
import { balance, read } from './support/incidentSetup.js';

const shifts = [
  { id: 'a', order: 1, name: 'Szkolenie' },
  { id: 'b', order: 2, name: 'Rutyna' },
  { id: 'c', order: 3, name: 'Centrum' },
];
const progressOf = (best) => new ShiftProgress(null, null, { best });

describe('menu główne: Kontynuuj', () => {
  it('zapis dyżuru w toku ma pierwszeństwo', () => {
    const target = continueTarget({
      saveMeta: { shiftId: 'b', elapsedSec: 125 },
      shifts,
      progress: progressOf({ a: 2 }),
    });
    expect(target).toMatchObject({ kind: 'resume', elapsedSec: 125 });
    const items = mainMenuItems({ target });
    expect(items[0]).toMatchObject({ id: MENU_IDS.CONTINUE, enabled: true, label: 'Kontynuuj' });
    expect(items[0].hint).toContain('Rutyna');
    expect(items[0].hint).toContain('2:05');
  });

  it('bez zapisu dyżuru: następny nieukończony dyżur kampanii', () => {
    const target = continueTarget({ saveMeta: null, shifts, progress: progressOf({ a: 3 }) });
    expect(target).toMatchObject({ kind: 'next', shift: { id: 'b' } });
    expect(mainMenuItems({ target })[0].label).toBe('Kontynuuj kampanię');
  });

  it('świeża kampania: pierwszy dyżur; wszystko ukończone i brak zapisu: wyłączone', () => {
    expect(continueTarget({ saveMeta: null, shifts, progress: progressOf({}) }).shift.id).toBe('a');
    const done = continueTarget({
      saveMeta: null,
      shifts,
      progress: progressOf({ a: 1, b: 1, c: 1 }),
    });
    expect(done).toBeNull();
    expect(mainMenuItems({ target: done })[0]).toMatchObject({
      enabled: false,
      hint: 'brak zapisu',
    });
  });

  it('zapis nieistniejącego dyżuru jest ignorowany', () => {
    const target = continueTarget({
      saveMeta: { shiftId: 'zniknął', elapsedSec: 5 },
      shifts,
      progress: progressOf({}),
    });
    expect(target.kind).toBe('next');
  });

  it('pozycje menu: kolejność jak w wymaganiach', () => {
    expect(mainMenuItems({ target: null }).map((i) => i.id)).toEqual([
      'continue',
      'newCampaign',
      'shifts',
      'endless',
      'daily',
      'lesson',
      'replay',
      'settings',
      'quit',
    ]);
    expect(formatClock(3725)).toBe('62:05');
  });
});

describe('nowa kampania', () => {
  it('reset przywraca stan startowy i zapisuje go', () => {
    const budgetCfg = balance.scoring.budget;
    const catalog = read('../../data/upgrades.json');
    const saved = [];
    const campaign = new Campaign({
      state: { ...newCampaignState(budgetCfg), budget: 99, progress: { a: 3 }, tutorialDone: true },
      catalog,
      budgetCfg,
      onChange: (s) => saved.push(JSON.stringify(s)),
    });
    campaign.state.heatmap = { a: [1] };
    const progress = campaign.progress;
    campaign.reset();
    expect(campaign.state).toEqual(newCampaignState(budgetCfg));
    expect(progress.isCompleted('a')).toBe(false); // ten sam obiekt postępu widzi reset
    expect(campaign.progress).toBe(progress);
    expect(JSON.parse(saved.at(-1))).toEqual(newCampaignState(budgetCfg));
  });
});

describe('napisy końcowe i informacja o AI', () => {
  const markdown = readFileSync(new URL('../CREDITS.md', import.meta.url), 'utf8');
  const credits = read('../../data/credits.json');
  const assets = parseCreditsAssets(markdown);

  it('czyta rejestr zasobów z CREDITS.md', () => {
    expect(assets.length).toBeGreaterThan(0);
    expect(assets.map((a) => a.file)).toContain('sprites/nexus.png');
    expect(assets.every((a) => ['tak', 'nie', 'do potwierdzenia'].includes(a.ai))).toBe(true);
  });

  it('informacja o AI jest zgodna z rejestrem', () => {
    const { ai, pending } = summarizeAi(assets);
    // rejestr zna zasoby z AI albo czekające na potwierdzenie -> napisy muszą o tym mówić
    if (ai + pending > 0) expect(credits.ai.used).toBe(true);
    expect(markdown).toContain('Claude Code');
    expect(credits.ai.tool).toContain('Claude Code');
    expect(credits.ai.statement).toContain('CREDITS.md');
    const text = creditsLines(credits, assets)
      .map((l) => l.text)
      .join('\n');
    expect(text).toContain(`${ai} z ${assets.length}`);
  });

  it('zespół ma imię i rolę, bez nazw handlowych w UI', () => {
    expect(credits.team.length).toBeGreaterThan(0);
    for (const p of credits.team) {
      expect(p.name).toBeTruthy();
      expect(p.role).toBeTruthy();
    }
    const all = JSON.stringify(creditsLines(credits, assets));
    for (const brand of ['Motorola', 'Avigilon', 'VESTA', 'CommandCentral']) {
      expect(all).not.toContain(brand);
    }
  });
});

describe('adaptery zapisu', () => {
  it('most Electrona dostaje nazwę miejsca zapisu', async () => {
    const calls = [];
    const bridge = {
      read: async (slot) => calls.push(['read', slot]),
      write: async (text, slot) => calls.push(['write', slot]),
      quarantine: async (text, slot) => calls.push(['quarantine', slot]),
      clear: async (slot) => calls.push(['clear', slot]),
    };
    const shift = createSaveAdapter({ nexus: { save: bridge } }, 'shift');
    await shift.read();
    await shift.write('x');
    await shift.quarantine('x');
    await shift.clear();
    expect(calls).toEqual([
      ['read', 'shift'],
      ['write', 'shift'],
      ['quarantine', 'shift'],
      ['clear', 'shift'],
    ]);
    calls.length = 0;
    await createBridgeAdapter(bridge).read(); // kampania: bez nazwy = domyślne miejsce
    expect(calls).toEqual([['read', undefined]]);
  });
});
