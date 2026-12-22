import Phaser from 'phaser';
import { ASSET_KEYS, SCENE_KEYS, SHIFT_PROGRESS_KEY } from '../core/config.js';
import { dataLoader, eventBus, gameClock } from '../core/index.js';
import { loadShifts } from '../core/shiftSources.js';
import { Campaign, newCampaignState } from '../systems/Campaign.js';
import {
  SaveStore,
  detectAdapter,
  detectScoreAdapter,
  detectShiftAdapter,
} from '../core/SaveStore.js';
import { Leaderboard } from '../core/Leaderboard.js';
import { ShiftSaveStore } from '../core/ShiftSaveStore.js';
import { getMapSource } from '../core/assetSources.js';
import { assets } from '../core/Assets.js';
import { startAudio } from '../audio.js';
import { CityMap } from '../world/CityMap.js';
import { TutorialSystem } from '../systems/TutorialSystem.js';
import { TutorialOverlay } from '../ui/TutorialOverlay.js';
import { GameSettings } from '../systems/GameSettings.js';
import { SettingsApplier } from '../ui/SettingsApplier.js';
import { SettingsPanel } from '../ui/SettingsPanel.js';
import { LessonSession } from '../systems/LessonSession.js';
import { LessonPanel } from '../ui/LessonPanel.js';
import { downloadText } from '../core/saveFile.js';

async function loadCityMap(key) {
  const source = getMapSource(key);
  let json;
  try {
    json = await source.load();
  } catch (err) {
    throw new Error(`Mapa "${source.file}": nie udało się wczytać (${err.message})`, {
      cause: err,
    });
  }
  return CityMap.fromTiled(json, source.file);
}

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.BOOT);
  }

  preload() {
    // Grafika jest opcjonalna: bez plików Assets generuje placeholdery.
    assets.preload(this);
  }

  // Zapis kampanii (plik w Electronie, localStorage w przeglądarce); uszkodzony zapis jest odrzucany.
  async loadCampaign(data) {
    const budgetCfg = data.balance.scoring.budget;
    const store = new SaveStore({
      adapter: detectAdapter(globalThis),
      freshState: () => newCampaignState(budgetCfg),
      legacyStorage: globalThis.localStorage,
      legacyKey: SHIFT_PROGRESS_KEY,
    });
    const { state, status } = await store.load();
    if (status === 'recovered') console.warn('Zapis kampanii odrzucony:', store.lastError?.message);
    const campaign = new Campaign({
      state,
      catalog: data.upgrades,
      budgetCfg,
      heatmapCfg: data.balance.heatmap,
      bus: eventBus,
      onChange: (s) => store.save(s),
    });
    if (status === 'legacy' || status === 'migrated') store.save(campaign.state);
    this.registry.set('campaign', campaign);
    this.registry.set('progress', campaign.progress);
    this.registry.set('saveStatus', status);
  }

  // Zapis dyżuru w toku (osobny od kampanii): tu tylko sprawdzamy, czy istnieje i czy jest cały.
  async loadShiftSave() {
    const store = new ShiftSaveStore({ adapter: detectShiftAdapter(globalThis) });
    const { status } = await store.load();
    if (status === 'recovered') {
      console.warn('Zapis dyżuru odrzucony:', store.lastError?.message);
      this.registry.set('menuNotice', 'Zapis dyżuru był uszkodzony i został odrzucony.');
    }
    this.registry.set('shiftSaves', store);
  }

  // Ustawienia gracza (osobny zapis od kampanii) żyją przez całą grę; stosowane od razu przy starcie.
  createSettings(data) {
    const settings = new GameSettings({
      bus: eventBus,
      cfg: data.balance.settings,
      storage: globalThis.localStorage ?? null,
      prefersReducedMotion: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    });
    const applier = new SettingsApplier({ bus: eventBus, settings });
    const panel = new SettingsPanel({
      bus: eventBus,
      settings,
      voiceAvailable: 'speechSynthesis' in globalThis,
    });
    this.registry.set('settings', settings);
    this.registry.set('settingsUi', { applier, panel });
  }

  // Tryb lekcji: sesja (osobny zapis) i okno nauczyciela.
  createLesson(data) {
    const session = new LessonSession({
      storage: globalThis.localStorage ?? null,
      cfg: data.balance.quiz,
      bus: eventBus,
    });
    const exportCsv = () => downloadText(session.fileName(), session.csv(data.balance.telemetry));
    const panel = new LessonPanel({ bus: eventBus, session, onExport: exportCsv });
    this.registry.set('lesson', { session, panel, exportCsv });
  }

  // Samouczek żyje przez całą grę (dymek działa też na ekranie oceny); startuje go scena City.
  createTutorial(data) {
    const campaign = this.registry.get('campaign');
    const system = new TutorialSystem({ bus: eventBus, clock: gameClock, data: data.tutorial });
    const overlay = new TutorialOverlay({ bus: eventBus });
    // Ukończenie i pominięcie zapisujemy; wyjście z dyżuru w trakcie ("aborted") nie.
    eventBus.on('tutorial:finished', ({ reason }) => {
      if (reason !== 'aborted') campaign.completeTutorial();
    });
    this.registry.set('tutorial', { system, overlay, data: data.tutorial });
  }

  async create() {
    assets.create(this);
    try {
      const data = await dataLoader.loadAll();
      this.registry.set('data', data);
      this.registry.set('shifts', loadShifts());
      this.createSettings(data);
      this.createLesson(data);
      await this.loadCampaign(data);
      await this.loadShiftSave();
      const scores = new Leaderboard({
        adapter: detectScoreAdapter(globalThis),
        cfg: data.balance.endless.table,
      });
      this.registry.set('leaderboard', await scores.load());
      this.createTutorial(data);
      startAudio(data.balance);
      this.registry.set('cityMap', await loadCityMap(ASSET_KEYS.CITY_MAP));
    } catch (err) {
      console.error(err);
      this.add.text(20, 20, err.message, { color: '#ff5d5d', wordWrap: { width: 1200 } });
      return;
    }
    this.scene.start(SCENE_KEYS.MENU);
  }
}
