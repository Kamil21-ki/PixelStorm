import { budgetReward } from './ScoringSystem.js';
import { ShiftProgress } from './ShiftProgress.js';
import { campaignPoints, packPoints, unpackPoints, validateHeatmapState } from './heatmap.js';
import { aggregateEffects, checkPurchase } from './Upgrades.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Stan nowej kampanii. budgetCfg: balance.scoring.budget.
export function newCampaignState(budgetCfg) {
  return {
    budget: budgetCfg.startingBudget,
    progress: {},
    upgrades: [],
    cameras: [],
    tutorialDone: false,
    heatmap: {},
  };
}

// Sprawdza kształt stanu z zapisu. -> komunikat błędu albo null.
export function validateCampaignState(s) {
  if (!isObj(s)) return 'stan kampanii: oczekiwano obiektu';
  if (!Number.isFinite(s.budget) || s.budget < 0) return 'budget: oczekiwano liczby >= 0';
  if (!isObj(s.progress)) return 'progress: oczekiwano obiektu';
  for (const [id, stars] of Object.entries(s.progress)) {
    if (!Number.isInteger(stars) || stars < 0 || stars > 3) return `progress.${id}: gwiazdki 0-3`;
  }
  const strings = (a) => Array.isArray(a) && a.every((v) => typeof v === 'string');
  if (!strings(s.upgrades)) return 'upgrades: oczekiwano listy id';
  if (!Array.isArray(s.cameras) || !s.cameras.every(Number.isInteger)) {
    return 'cameras: oczekiwano listy id slotów';
  }
  if (s.tutorialDone !== undefined && typeof s.tutorialDone !== 'boolean') {
    return 'tutorialDone: oczekiwano true/false';
  }
  if (s.heatmap !== undefined) return validateHeatmapState(s.heatmap);
  return null;
}

// Kampania: budżet, postęp, kupione ulepszenia i kamery zamontowane na mapie.
// state: obiekt z zapisu (zmieniany w miejscu); onChange(state) zapisuje go.
// catalog: data/upgrades.json; budgetCfg: balance.scoring.budget.
export class Campaign {
  constructor({ state, catalog, budgetCfg, heatmapCfg = null, bus = null, onChange = () => {} }) {
    this.state = state;
    this.catalog = catalog;
    this.budgetCfg = budgetCfg;
    this.heatmapCfg = heatmapCfg;
    this.bus = bus;
    this.onChange = onChange;
    // Katalog mógł się zmienić po zapisie: nieznane ulepszenia i sloty odrzucamy.
    state.heatmap ??= {};
    state.upgrades = state.upgrades.filter((id) => catalog.nodes[id]);
    state.cameras = [...new Set(state.cameras)].filter((id) => catalog.placementSlots.includes(id));
    state.cameras = state.cameras.slice(0, this.effects().cameraSlots);
    this.progress = new ShiftProgress(null, null, {
      best: state.progress,
      onChange: () => this.onChange(this.state),
    });
  }

  get budget() {
    return this.state.budget;
  }

  // Nowa kampania: stan jak na starcie gry (obiekty zostają te same, bo trzymają je inne moduły).
  reset() {
    for (const id of Object.keys(this.state.progress)) delete this.state.progress[id];
    Object.assign(this.state, {
      ...newCampaignState(this.budgetCfg),
      progress: this.state.progress,
    });
    this.bus?.emit('budget:changed', { total: this.state.budget, delta: 0, reason: 'newCampaign' });
    this.onChange(this.state);
  }

  get totalStars() {
    return Object.values(this.state.progress).reduce((a, b) => a + b, 0);
  }

  // Samouczek ukończony albo pominięty (zapis sprzed P24 nie ma pola = jeszcze nie).
  get tutorialDone() {
    return this.state.tutorialDone === true;
  }

  completeTutorial() {
    if (this.tutorialDone) return;
    this.state.tutorialDone = true;
    this.onChange(this.state);
  }

  // Punkty zgłoszeń zapisane dla dyżuru (powtórka zastępuje poprzedni zapis, nie sumuje się).
  shiftHeat(shiftId) {
    return unpackPoints(this.state.heatmap[shiftId] ?? []);
  }

  // Wszystkie zapisane dyżury; exceptShiftId pomija jeden (np. trwający, liczony na żywo).
  campaignHeat(exceptShiftId = null) {
    const entries = Object.entries(this.state.heatmap).filter(([id]) => id !== exceptShiftId);
    return campaignPoints(Object.fromEntries(entries));
  }

  get cameraSlots() {
    return [...this.state.cameras];
  }

  owns(id) {
    return this.state.upgrades.includes(id);
  }

  effects() {
    return aggregateEffects(this.catalog, this.state.upgrades);
  }

  changeBudget(delta, reason) {
    this.state.budget += delta;
    this.bus?.emit('budget:changed', { total: this.state.budget, delta, reason });
  }

  canPurchase(id) {
    return checkPurchase(this.catalog, id, {
      owned: this.state.upgrades,
      budget: this.state.budget,
      totalStars: this.totalStars,
    });
  }

  purchase(id) {
    const check = this.canPurchase(id);
    if (!check.ok) return check;
    const { cost } = this.catalog.nodes[id];
    this.state.upgrades.push(id);
    this.changeBudget(-cost, 'upgrade');
    this.bus?.emit('upgrade:purchased', { id, cost, budget: this.state.budget });
    this.onChange(this.state);
    return { ok: true };
  }

  // Wolne kamery do zamontowania (z kupionych "Montaż kamery AI").
  get cameraCredits() {
    return this.effects().cameraSlots - this.state.cameras.length;
  }

  placeCamera(slotId) {
    if (!this.catalog.placementSlots.includes(slotId)) return { ok: false, reason: 'badSlot' };
    if (this.state.cameras.includes(slotId)) return { ok: false, reason: 'occupied' };
    if (this.cameraCredits <= 0) return { ok: false, reason: 'noCredits' };
    this.state.cameras.push(slotId);
    this.bus?.emit('camera:installed', { slotId, installed: true });
    this.onChange(this.state);
    return { ok: true };
  }

  removeCamera(slotId) {
    if (!this.state.cameras.includes(slotId)) return { ok: false, reason: 'empty' };
    this.state.cameras = this.state.cameras.filter((id) => id !== slotId);
    this.bus?.emit('camera:installed', { slotId, installed: false });
    this.onChange(this.state);
    return { ok: true };
  }

  // Premia za quiz w trybie lekcji.
  awardQuiz(amount) {
    if (amount <= 0) return;
    this.changeBudget(amount, 'quiz');
    this.onChange(this.state);
  }

  // Zapisuje wynik dyżuru i dolicza budżet. result: wynik ShiftRunner (stars, report).
  // Powtórka ukończonego dyżuru i dyżur niezaliczony płacą ułamek (replayFraction).
  // -> { earned, reduced, stars, recordBroken }.
  awardShift(result) {
    const reduced = this.progress.isCompleted(result.shiftId) || result.stars === 0;
    const recordBroken = this.progress.record(result.shiftId, result.stars);
    if (!result.debug && result.incidentPoints) {
      const limit = this.heatmapCfg?.maxStoredPerShift ?? result.incidentPoints.length;
      this.state.heatmap[result.shiftId] = packPoints(result.incidentPoints, limit);
    }
    const earned = result.report
      ? budgetReward(result.report, result.stars, this.budgetCfg, { replay: reduced })
      : 0;
    if (earned > 0) this.changeBudget(earned, 'shift');
    this.onChange(this.state);
    return { earned, reduced, stars: result.stars, recordBroken };
  }
}
