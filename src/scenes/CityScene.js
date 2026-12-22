import { DroneSprite } from './city/DroneSprite.js';
import Phaser from 'phaser';
import {
  DEBUG_BALANCE_KEY,
  DEBUG_BLOCK_KEY,
  DEBUG_INCIDENT_KEY,
  DEBUG_KEY,
  DEBUG_MINIGAME_KEY,
  FONT_FAMILY,
  FX_LAYERS,
  GAME_WIDTH,
  HEATMAP_UI,
  ICON_ZOOM,
  INCIDENT_UI,
  MAP_CAMERA,
  MAP_COLORS,
  SCENE_KEYS,
  TUTORIAL_UI,
  VEHICLE_RENDER,
  minigameSceneKey,
} from '../core/config.js';
import { iconBoost } from '../core/assetManifest.js';
import { isDebugEnabled } from '../core/debugFlag.js';
import { downloadText } from '../core/saveFile.js';
import { telemetryFileName } from '../systems/Telemetry.js';
import { BalanceDebugPanel } from '../ui/BalanceDebugPanel.js';
import { eventBus, gameClock } from '../core/index.js';
import { CivilianTraffic, sirenVehicles } from '../systems/CivilianTraffic.js';
import { FxLayers } from '../systems/FxLayers.js';
import { ZoneOverlay } from './city/ZoneOverlay.js';
import { RadioSystem } from '../systems/RadioSystem.js';
import { shouldAutoStart } from '../systems/TutorialSystem.js';
import { createShiftWorld } from '../systems/ShiftWorld.js';
import { challengeShift } from '../systems/challengeShift.js';
import { aggregateEffects } from '../systems/Upgrades.js';
import { ShiftAutosave } from '../systems/ShiftAutosave.js';
import { campaignLoadout } from '../systems/ShiftResume.js';
import { applyShiftState } from '../systems/ShiftSnapshot.js';
import { MINIGAME_TYPES } from '../minigames/index.js';
import { DispatchHud } from '../ui/DispatchHud.js';
import { bindingLabel, onBinding } from './keys.js';
import { MapHud } from '../ui/MapHud.js';
import { ReplayBar } from '../ui/ReplayBar.js';
import { ReplayDriver } from '../systems/ReplayDriver.js';
import { ReplayPlayer } from '../systems/ReplayPlayer.js';
import { buildReplay, matchesRecording } from '../systems/replayFile.js';
import { MinigameDebugPanel } from '../ui/MinigameDebugPanel.js';
import { CameraMarker } from './city/CameraMarker.js';
import { CameraPreviews } from './city/CameraPreviews.js';
import { CityMapRenderer } from './city/CityMapRenderer.js';
import { ZoneMap } from '../world/zones.js';
import { DispatcherFilter } from './city/DispatcherFilter.js';
import { FireRenderer } from './city/FireRenderer.js';
import { HeatOverlay } from './city/HeatOverlay.js';
import { IncidentMarker } from './city/IncidentMarker.js';
import { MapCameraController } from './city/MapCameraController.js';
import { CivilianTrafficRenderer } from './city/CivilianTrafficRenderer.js';
import { TrafficOverlay } from './city/TrafficOverlay.js';
import { UiBridge } from './city/UiBridge.js';
import { VehicleSprite } from './city/VehicleSprite.js';
import { WeatherLayers } from './city/WeatherLayers.js';

export class CityScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.CITY);
  }

  // resume: migawka dyżuru z zapisu (menu "Kontynuuj"); wtedy samouczek się nie włącza.
  // challenge: 'endless' | 'daily' - bez kampanii, samouczka i zapisu dyżuru.
  // replay: nagranie do odtworzenia (bez kampanii, zapisów i samouczka); seekTo: krok startowy.
  init({
    shiftId,
    tutorial = false,
    resume = null,
    challenge = null,
    replay = null,
    seekTo = 0,
  } = {}) {
    this.replay = replay;
    this.seekTo = seekTo;
    if (replay) {
      resume = replay.initialState;
      challenge = replay.challenge;
    }
    this.resumeState = resume;
    this.resumeFailed = false;
    this.exiting = false;
    const shifts = this.registry.get('shifts');
    this.challenge = challenge;
    const { balance, upgrades } = this.registry.get('data');
    this.shift = replay
      ? replay.shift
      : challenge
        ? challengeShift({
            type: challenge,
            cfg: balance.endless,
            districtIds: this.registry.get('cityMap').districts.map((d) => d.id),
          })
        : (shifts.find((s) => s.id === shiftId) ?? shifts[0]);
    // Ulepszenia z centrum działają na dyżur; w wyzwaniach wszyscy mają wyposażenie bazowe.
    this.campaign = this.registry.get('campaign');
    this.upgrades =
      replay?.upgrades ?? (challenge ? aggregateEffects(upgrades, []) : this.campaign.effects());
    // Samouczek: wymuszony z menu albo automatycznie przy pierwszym uruchomieniu dyżuru 1.
    const { data } = this.registry.get('tutorial');
    this.tutorialMode =
      !replay &&
      !challenge &&
      !resume &&
      (tutorial ||
        shouldAutoStart({
          tutorial: data,
          shiftId: this.shift.id,
          tutorialDone: this.campaign.tutorialDone,
          shiftCompleted: this.campaign.progress.isCompleted(this.shift.id),
        }));
  }

  create() {
    gameClock.setTimeScale(1);
    this.map = this.registry.get('cityMap');
    const ts = this.map.tileSize;
    this.cameras.main.setBackgroundColor(MAP_COLORS.background);

    this.mapRenderer = new CityMapRenderer(this, this.map, {
      zones: new ZoneMap(this.registry.get('data').zones),
    });
    this.mapRenderer.onBaseDrawn = () => this.createDispatcherFilter();
    this.mapRenderer.draw();
    this.createFxLayers();
    this.createHud();
    this.cameraCtl = new MapCameraController(this, this.map.width * ts, this.map.height * ts, ts);
    this.hud = new MapHud();
    this.createDebugLayer();
    this.civilianLayer = this.add.container(0, 0); // pod markerami i wozami służb
    this.incidentLayer = this.add.container(0, 0); // pod pojazdami
    this.createWorld();
    this.restoreWorld();
    this.createCivilianTraffic();
    this.createAutosave();
    this.createFleet();
    this.trafficOverlay = new TrafficOverlay({
      scene: this,
      map: this.map,
      fleet: this.fleet,
      greenWave: this.greenWave,
      bus: eventBus,
    });
    this.createIncidents();
    this.createCameras();
    this.createHeat();
    this.createHazards();
    this.createMinigames();
    this.createBridge();
    const { radio, balance } = this.registry.get('data');
    this.radio = new RadioSystem({ bus: eventBus, data: radio, cfg: balance.audio.radio });
    this.createShift();
    this.createReplayBar();

    this.hoverDistrictId = undefined;
    this.hoverTile = null;
    this.input.on('pointermove', (p) => this.updateHover(p));
    this.input.on('gameout', () => this.setHover(null, null));
    this.input.on('pointerup', (p) => this.onPointerUp(p));

    for (const [layer, key] of Object.entries(FX_LAYERS.keys)) {
      this.input.keyboard.addKey(key, true).on('down', () => this.fxLayers.toggle(layer));
    }
    onBinding(this, 'heatmap', () => this.cycleHeat());
    this.input.keyboard.addKey(DEBUG_KEY, true).on('down', () => this.toggleDebug());
    this.input.keyboard.addKey(DEBUG_BLOCK_KEY).on('down', () => this.toggleBlockAtCursor());
    this.input.keyboard.addKey(DEBUG_INCIDENT_KEY).on('down', () => this.spawnDebugIncident());
    this.input.keyboard
      .addKey(DEBUG_MINIGAME_KEY, true)
      .on('down', () => this.minigamePanel.toggle());
    this.createBalanceTools();
    this.createTutorial();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.destroyTutorial();
      gameClock.setTimeScale(1);
      this.balancePanel?.destroy();
      eventBus.off('telemetry:ready', this.onTelemetry);
      this.zoneOverlay?.destroy();
      this.heat.destroy();
      this.radio.destroy();
      this.hud.destroy();
      this.minigamePanel.destroy();
      this.bridge.destroy();
      this.dispatchHud.destroy();
      eventBus.off('ui:layout', this.onLayout);
      this.cameraPreviews.destroy();
      this.fxLayers.destroy();
      this.weather.destroy();
      this.dispatcherFilter.destroy();
      this.fireRenderer.destroy();
      this.trafficOverlay.destroy();
      this.civilianRenderer.destroy();
      eventBus.off('settings:changed', this.onCivilianSetting);
      this.driver.destroy();
      this.replayBar?.destroy();
      this.world.destroy();
      for (const [name, fn] of this.busHandlers) eventBus.off(name, fn);
    });

    if (this.resumeFailed) this.scene.start(SCENE_KEYS.MENU);

    eventBus.emit('map:loaded', {
      width: this.map.width,
      height: this.map.height,
      districts: this.map.districts.map(({ id, name }) => ({ id, name })),
    });
  }

  // Samouczek (system i nakładkę tworzy BootScene): scena podaje tylko cele z mapy i zasady pauzy.
  createTutorial() {
    const { system, overlay } = this.registry.get('tutorial');
    this.tutorialSystem = system;
    system.canPause = () => !this.minigames.isActive;
    overlay.setMapResolver((target) => this.tutorialTargetRect(target));
    if (this.tutorialMode) system.start();
  }

  // Po końcu dyżuru samouczek zostaje na ekran oceny; wyjście inną drogą go przerywa.
  destroyTutorial() {
    const { overlay } = this.registry.get('tutorial');
    overlay.setMapResolver(null);
    if (this.tutorialSystem.active && this.tutorialSystem.state !== 'hold') {
      this.tutorialSystem.abort();
    }
  }

  // Cel z mapy -> prostokąt w pikselach okna (null: poza widokiem mapy albo brak celu).
  tutorialTargetRect(target) {
    const tile = this.tutorialTargetTile(target);
    if (!tile) return null;
    const ts = this.map.tileSize;
    const cam = this.cameras.main;
    const canvas = this.game.canvas.getBoundingClientRect();
    const k = canvas.width / GAME_WIDTH;
    const toScreen = (world, scroll, origin, size) =>
      origin + size / 2 + (world - scroll - size / 2) * cam.zoom;
    const gx = toScreen((tile.x + 0.5) * ts, cam.scrollX, cam.x, cam.width);
    const gy = toScreen((tile.y + 0.5) * ts, cam.scrollY, cam.y, cam.height);
    if (gx < cam.x || gx > cam.x + cam.width || gy < cam.y || gy > cam.y + cam.height) return null;
    const radius = TUTORIAL_UI.mapHighlightTiles * ts * cam.zoom;
    const half = Math.max(TUTORIAL_UI.mapHighlightMinPx, radius * k);
    return {
      left: canvas.left + gx * k - half,
      top: canvas.top + gy * k - half,
      width: 2 * half,
      height: 2 * half,
    };
  }

  // Kafel celu: zgłoszenie (wybrane albo pierwsze otwarte), kamera widząca je, wolne skrzyżowanie.
  tutorialTargetTile(target) {
    const open = this.incidents.incidents.filter((i) => !i.isClosed);
    const incident = this.incidents.get(this.selectedIncidentId) ?? open[0] ?? null;
    if (target === 'incident') return incident?.position ?? null;
    if (target === 'camera') {
      const free = this.cameraSystem.cameras.filter(
        (c) => c.powered && !this.cameraPreviews.isOpen(c.id),
      );
      const blocked = this.cameraSystem.isBlocked;
      const seeing = incident && free.find((c) => c.sees(incident.position, blocked));
      return (seeing ?? free[0])?.position ?? null;
    }
    const first = this.greenWave
      .candidates()
      .filter((c) => !this.greenWave.isActive(c.intersectionId))
      .sort((a, b) => a.tilesAhead - b.tilesAhead)[0];
    return this.map.intersections.find((n) => n.id === first?.intersectionId)?.tile ?? null;
  }

  // Narzędzia balansu (F8) tylko w buildzie deweloperskim / z flagą debug; telemetria w Electronie
  // zapisuje się sama po każdym dyżurze (katalog danych użytkownika).
  createBalanceTools() {
    if (isDebugEnabled()) {
      this.balancePanel = new BalanceDebugPanel({
        tools: this.world.debug,
        world: this.world,
        getFps: () => this.game.loop.actualFps,
        getSelectedIncidentId: () => this.selectedIncidentId,
        download: (name, text) => downloadText(name, text),
        parent: document.getElementById('game'),
      });
      this.input.keyboard
        .addKey(DEBUG_BALANCE_KEY, true)
        .on('down', () => this.balancePanel.toggle());
    }
    this.onTelemetry = async ({ shiftId, csv }) => {
      const writer = globalThis.nexus?.telemetry;
      if (!writer || this.replay) return;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      try {
        for (const kind of ['incidents', 'minigames']) {
          await writer.write(telemetryFileName(shiftId, stamp, kind), csv[kind]);
        }
        eventBus.emit('telemetry:saved', { shiftId, stamp });
      } catch (err) {
        console.warn('Telemetria: zapis nie powiódł się', err);
      }
    };
    eventBus.on('telemetry:ready', this.onTelemetry);
  }

  // Logika dyżuru bez grafiki (te same systemy używa bot `npm run sim`).
  createWorld() {
    const data = this.registry.get('data');
    this.world = createShiftWorld({
      data,
      map: this.map,
      shift: this.shift,
      upgrades: this.upgrades,
      cameraSlots: this.cameraSlots(),
      bus: eventBus,
      clock: gameClock,
      launcher: {
        // W powtórce ekranu minigry nie ma: wynik przychodzi z nagrania.
        open: (type, params) => {
          if (!this.replay) this.scene.launch(minigameSceneKey(type), params);
        },
        close: (type) => this.scene.stop(minigameSceneKey(type)),
      },
    });
    this.createDriver();
    Object.assign(this, {
      pathfinder: this.world.pathfinder,
      traffic: this.world.traffic,
      fleet: this.world.fleet,
      weatherSystem: this.world.weatherSystem,
      greenWave: this.world.greenWave,
      timeline: this.world.timeline,
      incidents: this.world.incidents,
      dispatch: this.world.dispatch,
      cameraSystem: this.world.cameraSystem,
      fire: this.world.fire,
      escalation: this.world.escalation,
      hazards: this.world.hazards,
      minigames: this.world.minigames,
      power: this.world.power,
      zones: this.world.zones,
      comms: this.world.comms,
      sensors: this.world.sensors,
      lpr: this.world.lpr,
      drones: this.world.drones,
      scoring: this.world.scoring,
      shiftRunner: this.world.shiftRunner,
    });
  }

  cameraSlots() {
    if (this.replay) return this.replay.cameraSlots;
    return this.challenge ? [] : this.campaign.cameraSlots;
  }

  // Krok symulacji i kolejka rozkazów: nagrywanie albo odtwarzanie.
  createDriver() {
    const { balance } = this.registry.get('data');
    this.driver = new ReplayDriver({ world: this.world, cfg: balance.replay, replay: this.replay });
    this.player = this.replay
      ? new ReplayPlayer({ driver: this.driver, cfg: balance.replay })
      : null;
    if (this.player && this.seekTo > 0) this.player.seek(this.seekTo);
    // Samouczek zatrzymuje zegar w środku kroku - takiego przebiegu nie da się wiernie nagrać.
    if (this.replay || this.tutorialMode) return;
    this.replaySetup = structuredClone({
      shift: this.shift,
      upgrades: this.upgrades,
      cameraSlots: this.cameraSlots(),
      challenge: this.challenge,
      initialState: this.resumeState,
      budget: this.challenge ? this.shift.start.budget : this.campaign.budget,
    });
  }

  createReplayBar() {
    if (!this.player) return;
    const restart = (seekTo) => this.scene.restart({ replay: this.replay, seekTo });
    this.replayBar = new ReplayBar({
      player: this.player,
      onSeek: (tick) => {
        if (!this.player.seek(tick)) restart(tick);
      },
      onRestart: () => restart(0),
      onExit: () => this.scene.start(SCENE_KEYS.MENU),
    });
  }

  // Koniec dyżuru: w grze doklejamy nagranie do wyniku, w powtórce porównujemy wynik.
  finishShift(result) {
    if (this.player) {
      this.replayBar.showResult(result, matchesRecording(result, this.replay));
      return;
    }
    if (this.replaySetup) {
      result.replay = buildReplay({
        driver: this.driver,
        setup: this.replaySetup,
        result,
        data: this.registry.get('data'),
      });
    }
    const next = this.challenge ? SCENE_KEYS.CHALLENGE_RESULT : SCENE_KEYS.DEBRIEF;
    this.scene.start(next, { result });
  }

  // Koniec dyżuru -> ekran podsumowania; nakładka stref; start przebiegu dyżuru.
  createShift() {
    this.createZones();
    this.onShiftEnded = (result) => this.finishShift(result);
    eventBus.on('shift:ended', this.onShiftEnded);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      eventBus.off('shift:ended', this.onShiftEnded),
    );
    this.world.start();
    this.driver.begin();
    const own = this.challenge ? this.shift.start.budget : this.campaign.budget;
    eventBus.emit('budget:changed', {
      total: this.replay ? this.replay.budget : own,
      delta: 0,
      reason: this.resumeState ? 'shiftResume' : 'shiftStart',
    });
    if (this.resumeState) {
      eventBus.emit('shift:restored', {
        shiftId: this.shift.id,
        elapsedSec: this.incidents.timeSec,
      });
      // Minigra przerwana zapisem wraca po zbudowaniu widoku.
      this.time.delayedCall(0, () => void this.driver.submit({ type: 'startNext' }));
    }
  }

  // Odtworzenie dyżuru z zapisu w świeżo zbudowanym świecie (przed rysowaniem floty i zgłoszeń).
  // Zapis był sprawdzony w menu; gdyby mimo to się nie udał, świat jest niepewny: wracamy do menu.
  restoreWorld() {
    if (!this.resumeState) return;
    try {
      const { budget } = applyShiftState(this.world, this.resumeState);
      if (!this.replay) this.campaign.state.budget = budget;
    } catch (err) {
      console.error(err);
      eventBus.emit('shift:save-rejected', { reason: err.message });
      this.registry.set('menuNotice', 'Zapis dyżuru był uszkodzony i został odrzucony.');
      this.resumeFailed = true;
    }
  }

  // Zapis dyżuru w toku: co kilkadziesiąt sekund, przy wyjściu do menu i przy ukryciu okna.
  createAutosave() {
    // Wyzwania nie zapisują i nie kasują zapisu dyżuru kampanii.
    this.autosave = null;
    if (this.challenge || this.replay) return;
    const store = this.registry.get('shiftSaves');
    const { balance } = this.registry.get('data');
    this.autosave = new ShiftAutosave({
      world: this.world,
      store,
      bus: eventBus,
      cfg: balance.saves,
      getBudget: () => this.campaign.budget,
      getLoadout: () => campaignLoadout(this.campaign),
      enabled: () => !this.tutorialMode && !this.resumeFailed,
    });
    if (this.resumeFailed) store.clear();
    this.onVisibility = () => {
      if (document.visibilityState === 'hidden') void this.autosave?.save('hidden');
    };
    document.addEventListener('visibilitychange', this.onVisibility);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.removeEventListener('visibilitychange', this.onVisibility);
      this.autosave.destroy();
    });
  }

  // Wyjście do menu w trakcie dyżuru: najpierw zapis, potem zmiana sceny.
  async exitToMenu() {
    if (this.exiting) return;
    this.exiting = true;
    await this.autosave?.save('exit');
    this.scene.start(SCENE_KEYS.MENU);
  }

  // Nakładka stref (czujniki IoT, łączność w tunelu, LPR); same systemy tworzy świat.
  createZones() {
    const shift = this.shift;
    this.bridge.attachSensors(this.sensors);
    if (!shift.comms && !shift.sensorEvents && !shift.lpr) return;
    const zoneLayer = this.add.container(0, 0);
    this.children.moveBelow(zoneLayer, this.incidentLayer);
    this.zoneOverlay = new ZoneOverlay({
      scene: this,
      layer: zoneLayer,
      zones: this.zones,
      sensors: this.sensors,
      comms: this.comms,
      lpr: this.lpr,
      tileSize: this.map.tileSize,
    });
  }

  // Nakładka trybu dyspozytorskiego: wstawiana przez renderer mapy tuż po terenie.
  createDispatcherFilter() {
    const margin = MAP_CAMERA.boundsMarginTiles * this.map.tileSize;
    this.dispatcherFilter = new DispatcherFilter(this, {
      x: -margin,
      y: -margin,
      width: this.map.width * this.map.tileSize + 2 * margin,
      height: this.map.height * this.map.tileSize + 2 * margin,
    });
  }

  // Warstwy efektów (deszcz, mgła, tryb dyspozytorski): stan w FxLayers, rysunek w scenie.
  createFxLayers() {
    this.weather = new WeatherLayers(this, this.map.tileSize);
    this.fxLayers = new FxLayers({ bus: eventBus });
    const apply = ({ layer, on }) => {
      if (layer === 'dispatcher') this.dispatcherFilter.setEnabled(on);
      else this.weather.setEnabled(layer, on);
    };
    const handler = (e) => apply(e);
    eventBus.on('fx:changed', handler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => eventBus.off('fx:changed', handler));
  }

  // Interfejs HTML (kolumny, góra, dół). Mapa dostaje obszar bez prawej kolumny.
  createHud() {
    const { balance } = this.registry.get('data');
    this.dispatchHud = new DispatchHud({
      bus: eventBus,
      canvas: this.game.canvas,
      speeds: balance.timeSpeeds,
      settings: this.registry.get('settings'),
      maxPreviews: balance.cameras.maxPreviews,
    });
    this.applyMapViewport(this.dispatchHud.layout.mapViewport());
    this.onLayout = (vp) => this.applyMapViewport(vp);
    eventBus.on('ui:layout', this.onLayout);
  }

  applyMapViewport({ x, y, width, height }) {
    this.cameras.main.setViewport(x, y, width, height);
  }

  // Most UI <-> systemy: żądania z interfejsu i stan do wyświetlenia (ui:snapshot).
  createBridge() {
    this.bridge = new UiBridge({
      bus: eventBus,
      clock: gameClock,
      incidents: this.incidents,
      fleet: this.fleet,
      dispatch: this.dispatch,
      greenWave: this.greenWave,
      map: this.map,
      minigames: this.minigames,
      hospitals: this.world.hospitals,
      massEvents: this.world.massEvents,
      analyst: this.world.analyst,
      drones: this.drones,
      onMenu: () => this.exitToMenu(),
      driver: this.driver,
    });
    this.bridge.publish();
  }

  // Ruch cywilny: logika poza światem dyżuru (własny RNG, bez wpływu na zapis i symulację),
  // włączany w ustawieniach; wozy z sygnałami są dla niego źródłem ustępowania.
  createCivilianTraffic() {
    const { balance } = this.registry.get('data');
    const settings = this.registry.get('settings');
    this.civilian = new CivilianTraffic({
      map: this.map,
      pathfinder: this.pathfinder,
      traffic: this.traffic,
      cfg: balance.civilianTraffic,
      bus: eventBus,
      emergencies: () => sirenVehicles(this.fleet.vehicles),
    });
    this.civilian.setEnabled(settings.get('civilianTraffic'));
    this.civilianRenderer = new CivilianTrafficRenderer({
      scene: this,
      layer: this.civilianLayer,
      civilian: this.civilian,
      tileSize: this.map.tileSize,
    });
    this.onCivilianSetting = ({ keys }) => {
      if (keys.includes('civilianTraffic'))
        this.civilian.setEnabled(settings.get('civilianTraffic'));
    };
    eventBus.on('settings:changed', this.onCivilianSetting);
  }

  createFleet() {
    this.vehicleSprites = this.world.vehicles.map(
      (v) => new VehicleSprite(this, v, this.map.tileSize),
    );
    this.selectedUnitId = null;
  }

  createIncidents() {
    this.incidentMarkers = new Map();
    this.selectedIncidentId = null;
    this.panelRefreshMs = 0;
    this.busHandlers = [
      ['incident:created', ({ id }) => this.addMarker(id)],
      ['incident:resolved', ({ id }) => this.removeMarker(id)],
      ['incident:focus', (e) => this.focusIncident(e)],
    ];
    for (const [name, fn] of this.busHandlers) eventBus.on(name, fn);
    // Zgłoszenia odtworzone z zapisu nie wysyłają incident:created - znaczniki dorabiamy tu.
    for (const incident of this.incidents.active()) this.addMarker(incident.id);
  }

  // Rysowanie pożarów (logika pożarów i blokad jest w świecie dyżuru).
  createHazards() {
    const { balance } = this.registry.get('data');
    this.fireRenderer = new FireRenderer({
      scene: this,
      layer: this.incidentLayer,
      fire: this.fire,
      tileSize: this.map.tileSize,
      maxEmitters: balance.fire.maxEmitters,
      bus: eventBus,
    });
  }

  // Minigry: nakładka nad miastem, slow-motion, efekty na zgłoszeniu.
  createMinigames() {
    this.minigamePanel = new MinigameDebugPanel({
      types: MINIGAME_TYPES,
      getIncidentId: () => this.selectedIncidentId,
      onStart: (minigame) =>
        void this.driver.submit({
          type: 'minigameStart',
          minigame,
          incidentId: this.selectedIncidentId,
        }),
    });
    const handlers = [
      [
        'minigame:start',
        () => {
          this.cameraCtl.locked = !this.replay; // w powtórce kamera zostaje swobodna
          this.cameraCtl.isDragging = false;
        },
      ],
      [
        'minigame:end',
        () => {
          this.cameraCtl.locked = false;
        },
      ],
    ];
    for (const [name, fn] of handlers) eventBus.on(name, fn);
    this.busHandlers.push(...handlers);
  }

  // Sieć kamer AI: stożki pod zgłoszeniami, ikony nad nimi, podglądy na żywo.
  createCameras() {
    const coneLayer = this.add.container(0, 0);
    const iconLayer = this.add.container(0, 0);
    this.children.moveBelow(coneLayer, this.incidentLayer); // stożki pod zgłoszeniami
    this.cameraMarkers = new Map(
      this.cameraSystem.cameras.map((c) => [
        c.id,
        new CameraMarker(this, coneLayer, iconLayer, c, this.map),
      ]),
    );
    const droneCones = this.add.container(0, 0);
    const droneIcons = this.add.container(0, 0); // nad ikonami kamer i zgłoszeń
    this.children.moveBelow(droneCones, this.incidentLayer);
    this.droneSprites = this.drones.drones.map(
      (d) => new DroneSprite(this, droneCones, droneIcons, d, this.map.tileSize),
    );
    this.cameraPreviews = new CameraPreviews({
      scene: this,
      panel: this.dispatchHud.cameraPanel,
      tileSize: this.map.tileSize,
      ignored: [coneLayer, droneCones, this.dispatcherFilter.overlay, ...this.weather.objects],
      onChange: (id, open) => {
        this.cameraMarkers.get(id)?.setSelected(open);
        void this.driver.submit({ type: 'previews', ids: [...this.cameraPreviews.open.keys()] });
        eventBus.emit('camera:preview', { id, open });
      },
    });
  }

  // Mapa cieplna zgłoszeń (H): wył. -> ten dyżur -> cała kampania -> wył.
  createHeat() {
    const { balance } = this.registry.get('data');
    this.heatScope = -1;
    this.heat = new HeatOverlay({
      scene: this,
      below: this.incidentLayer,
      map: this.map,
      cfg: balance.heatmap,
      getPoints: (scope) => this.heatPoints(scope),
      getCameras: () => this.cameraSystem.cameras,
      onChange: (analysis) => this.showHeatLegend(analysis),
    });
  }

  // Zgłoszenia trwającego dyżuru liczone na żywo; kampania = zapisane dyżury + bieżący.
  heatPoints(scope) {
    const live = this.world.telemetry.points();
    if (scope === 'shift') return live;
    return [...this.campaign.campaignHeat(this.shift.id), ...live];
  }

  cycleHeat() {
    if (this.minigames.isActive && !this.replay) return;
    this.heatScope += 1;
    if (this.heatScope >= HEATMAP_UI.scopes.length) this.heatScope = -1;
    const scope = HEATMAP_UI.scopes[this.heatScope] ?? null;
    this.heat.setScope(scope);
    if (scope === null) this.hud.setHeat(null);
    eventBus.emit('heatmap:scope', { scope });
  }

  showHeatLegend(analysis) {
    const scope = this.heat.scope;
    if (!scope) return;
    const dead = analysis.hotspots.filter((h) => h.deadZone).length;
    const [first, ...rest] = HEATMAP_UI.stops;
    const stops = [first, ...rest].map(
      (s) => `#${s.color.toString(16).padStart(6, '0')} ${s.at * 100}%`,
    );
    this.hud.setHeat({
      title: `Mapa ciepła: ${HEATMAP_UI.scopeLabels[scope]}`,
      cold: HEATMAP_UI.legendLabels.cold,
      hot: HEATMAP_UI.legendLabels.hot,
      gradient: `linear-gradient(90deg, ${stops.join(', ')})`,
      summary: `Zgłoszeń: ${analysis.total}. Obszary poza zasięgiem kamer: ${dead} (czerwony pierścień). ${bindingLabel(this, 'heatmap')} - zmiana trybu.`,
    });
  }

  cameraAt(worldX, worldY) {
    for (const m of this.cameraMarkers.values()) if (m.hitTest(worldX, worldY)) return m.camera;
    return null;
  }

  addMarker(id) {
    const inc = this.incidents.get(id);
    const marker = new IncidentMarker(this, this.incidentLayer, inc, this.map.tileSize);
    marker.setBoost(this.iconBoost ?? 1);
    this.incidentMarkers.set(id, marker);
  }

  removeMarker(id) {
    this.incidentMarkers.get(id)?.destroy();
    this.incidentMarkers.delete(id);
  }

  focusIncident({ id, source }) {
    this.incidentMarkers.get(this.selectedIncidentId)?.setSelected(false);
    this.selectedIncidentId = id;
    const marker = this.incidentMarkers.get(id);
    if (!marker) return;
    marker.setSelected(true);
    if (source === 'list') {
      const { x, y } = marker.worldPosition;
      this.cameras.main.pan(x, y, MAP_CAMERA.focusPanMs, 'Sine.easeInOut');
    }
  }

  incidentAt(worldX, worldY) {
    for (const [id, m] of this.incidentMarkers) if (m.hitTest(worldX, worldY)) return id;
    return null;
  }

  async spawnDebugIncident() {
    if (!this.debugOn || this.minigames.isActive) return;
    const inc = await this.driver.submit({ type: 'debugSpawn' });
    if (inc) eventBus.emit('incident:focus', { id: inc.id, source: 'list' });
  }

  update(time, delta) {
    if (this.resumeFailed) return;
    this.cameraCtl.update(delta);
    if (this.player) {
      void this.player.update(delta);
      this.replayBar.sync();
    } else void this.driver.advance(delta);
    this.civilian.update(delta, gameClock.delta(delta));
    this.autosave?.update(delta);
    this.balancePanel?.update(delta);
    this.zoneOverlay?.sync(time);
    this.heat.sync();
    this.fireRenderer.sync();
    this.applyIconBoost();
    this.weather.sync(delta);
    this.civilianRenderer.sync(delta);
    for (const s of this.vehicleSprites) s.sync(time, delta);
    this.trafficOverlay.sync(time);
    for (const m of this.incidentMarkers.values()) m.sync(time);
    for (const m of this.cameraMarkers.values()) m.sync(time);
    this.cameraPreviews.update();
    for (const s of this.droneSprites) s.sync(time);
    this.panelRefreshMs += delta;
    if (this.panelRefreshMs >= INCIDENT_UI.refreshMs) {
      this.panelRefreshMs = 0;
      this.bridge.publish();
    }
    if (this.debugOn) {
      this.drawDebugRoutes();
      this.refreshDebug();
    }
  }

  // Przy oddalonej mapie ikony rosną, żeby przy 50% zoomu zostały czytelne.
  applyIconBoost() {
    const boost = iconBoost(this.cameras.main.zoom, ICON_ZOOM);
    if (boost === this.iconBoost) return;
    this.iconBoost = boost;
    this.mapRenderer.setIconBoost(boost);
    for (const s of this.vehicleSprites) s.setBoost(boost);
    for (const s of this.droneSprites) s.setBoost(boost);
    for (const m of this.cameraMarkers.values()) m.setBoost(boost);
    for (const m of this.incidentMarkers.values()) m.setBoost(boost);
  }

  // Klik w ikonę zgłoszenia wybiera je. Debug (F3): klik w pojazd zaznacza,
  // klik w mapę wysyła zaznaczony pojazd.
  onPointerUp(pointer) {
    // Puszczenie przycisku nad panelem HTML też trafia do Phasera - pomijamy.
    if (this.minigames.isActive && !this.replay) return;
    if (pointer.event?.target !== this.game.canvas || this.cameraCtl.isDragging) return;
    const world = this.cameraCtl.screenToWorld(pointer.x, pointer.y);
    if (!this.debugOn || !this.selectedUnitId) {
      if (this.handleZoneClick(world)) return;
      const incidentId = this.incidentAt(world.x, world.y);
      if (incidentId) {
        eventBus.emit('incident:focus', { id: incidentId, source: 'map' });
        return;
      }
      const camera = this.cameraAt(world.x, world.y);
      if (camera) {
        this.cameraPreviews.toggle(camera);
        return;
      }
      const intersectionId = this.trafficOverlay.intersectionAt(world.x, world.y);
      if (intersectionId !== null) {
        void this.driver.submit({ type: 'greenWaveAt', intersectionId });
        return;
      }
    }
    if (!this.debugOn) return;
    const ts = this.map.tileSize;
    const hit = this.fleet.vehicleAt(
      world.x / ts - 0.5,
      world.y / ts - 0.5,
      VEHICLE_RENDER.selectRadiusTiles,
    );
    if (hit) {
      this.selectUnit(hit.id === this.selectedUnitId ? null : hit.id);
      return;
    }
    if (!this.selectedUnitId) return;
    const tile = this.map.worldToTile(world.x, world.y);
    const target = this.pathfinder.nearestRoadTile(tile.x, tile.y);
    if (target) {
      void this.driver.submit({ type: 'debugDispatch', unitId: this.selectedUnitId, target });
    }
  }

  // Klik w przekaźnik tunelu uruchamia go; klik w wykryty pojazd LPR ostrzega służby.
  handleZoneClick(world) {
    const relay = this.zoneOverlay?.relayAt(world.x, world.y);
    if (relay) {
      void this.driver.submit({ type: 'relay', relayId: relay.id });
      return true;
    }
    const vehicle = this.zoneOverlay?.lprVehicleAt(world.x, world.y);
    if (!vehicle) return false;
    void this.driver.submit({ type: 'lprWarn', vehicleId: vehicle.id });
    return true;
  }

  selectUnit(unitId) {
    this.selectedUnitId = unitId;
    for (const s of this.vehicleSprites) s.setSelected(s.vehicle.id === unitId);
  }

  toggleBlockAtCursor() {
    const t = this.hoverTile;
    if (!this.debugOn || !t || this.minigames.isActive) return;
    void this.driver.submit({ type: 'debugBlock', x: t.x, y: t.y });
  }

  drawDebugRoutes() {
    const g = this.debugRoutes;
    const ts = this.map.tileSize;
    const c = (v) => (v + 0.5) * ts;
    g.clear();
    g.fillStyle(MAP_COLORS.blockedTile, MAP_COLORS.blockedTileAlpha);
    for (const t of this.pathfinder.blockedTiles()) g.fillRect(t.x * ts, t.y * ts, ts, ts);
    for (const v of this.fleet.vehicles) {
      const rest = v.remainingPath();
      if (rest.length === 0) continue;
      g.lineStyle(
        VEHICLE_RENDER.pathLineWidth,
        MAP_COLORS.vehicle[v.service],
        MAP_COLORS.debugPathAlpha,
      );
      g.beginPath();
      g.moveTo(c(v.position.x), c(v.position.y));
      for (const t of rest) g.lineTo(c(t.x), c(t.y));
      g.strokePath();
    }
  }

  updateHover(pointer) {
    const world = this.cameraCtl.screenToWorld(pointer.x, pointer.y);
    const tile = this.map.worldToTile(world.x, world.y);
    this.setHover(tile, this.map.districtAt(tile.x, tile.y));
  }

  setHover(tile, district) {
    this.hoverTile = tile && this.map.inBounds(tile.x, tile.y) ? tile : null;
    const id = district?.id ?? null;
    if (id !== this.hoverDistrictId) {
      this.hoverDistrictId = id;
      this.mapRenderer.setHoverDistrict(district);
      this.hud.setDistrict(district);
      eventBus.emit('map:district-hover', { districtId: id });
    }
    if (this.debugOn) this.refreshDebug();
  }

  createDebugLayer() {
    const ts = this.map.tileSize;
    this.debugOn = false;
    this.debugLayer = this.add.container(0, 0).setVisible(false);

    const grid = this.add.graphics();
    grid.lineStyle(1, MAP_COLORS.debugGrid, MAP_COLORS.debugGridAlpha);
    for (let x = 0; x <= this.map.width; x++)
      grid.lineBetween(x * ts, 0, x * ts, this.map.height * ts);
    for (let y = 0; y <= this.map.height; y++)
      grid.lineBetween(0, y * ts, this.map.width * ts, y * ts);
    this.debugLayer.add(grid);

    for (const n of this.map.intersections) {
      const label = this.add
        .text((n.tile.x + 0.5) * ts, (n.tile.y + 0.5) * ts, `#${n.id}`, {
          fontFamily: FONT_FAMILY,
          fontSize: `${ts / 2}px`,
          color: MAP_COLORS.debugLabelText,
          backgroundColor: MAP_COLORS.debugLabelBg,
          padding: { x: 3, y: 1 },
        })
        .setOrigin(0.5);
      this.debugLayer.add(label);
    }

    this.debugRoutes = this.add.graphics();
    this.debugCursor = this.add.graphics();
    this.debugLayer.add([this.debugRoutes, this.debugCursor]);
  }

  toggleDebug() {
    this.debugOn = !this.debugOn;
    if (!this.debugOn) this.selectUnit(null);
    this.debugLayer.setVisible(this.debugOn);
    this.hud.setDebugVisible(this.debugOn);
    if (this.debugOn) this.refreshDebug();
  }

  refreshDebug() {
    const ts = this.map.tileSize;
    const t = this.hoverTile;
    this.debugCursor.clear();
    const lines = ['DEBUG (F3)'];
    if (t) {
      this.debugCursor.lineStyle(2, MAP_COLORS.debugCursor, 1);
      this.debugCursor.strokeRect(t.x * ts, t.y * ts, ts, ts);
      const road = this.map.getRoad(t.x, t.y);
      const building = this.map.getBuilding(t.x, t.y);
      const blocked = this.pathfinder.isBlocked(t.x, t.y) ? ' [BLOKADA]' : '';
      lines.push(
        `kafel: ${t.x}, ${t.y}`,
        `teren: ${this.map.getTerrain(t.x, t.y)}`,
        `droga: ${road ? `${road.roadType} x${road.speedFactor}${blocked}` : '-'}`,
        `budynek: ${building ? `${building.kind} (${building.flammability})` : '-'}`,
      );
    } else {
      lines.push('kafel: -');
    }
    lines.push(`zoom: ${this.cameras.main.zoom.toFixed(2)}`, '', 'Pojazdy:');
    for (const v of this.fleet.vehicles) {
      const mark = v.id === this.selectedUnitId ? '>' : ' ';
      const eta = v.isMoving ? ` ETA ${v.etaSec.toFixed(1)} s` : '';
      const wait = v.waitingForRoute ? ' (brak trasy)' : '';
      lines.push(`${mark} ${v.spec.name}: ${v.state}${eta}${wait}`);
    }
    lines.push(
      '',
      'klik pojazd -> klik cel: wyślij',
      `${DEBUG_BLOCK_KEY}: blokada kafla`,
      `${DEBUG_INCIDENT_KEY}: losowe zgłoszenie`,
      `${DEBUG_MINIGAME_KEY}: panel minigier`,
    );
    this.hud.setDebugText(lines.join('\n'));
  }
}
