import Phaser from 'phaser';
import {
  DEBUG_BLOCK_KEY,
  DEBUG_INCIDENT_KEY,
  DEBUG_KEY,
  DEBUG_MINIGAME_KEY,
  FONT_FAMILY,
  FX_LAYERS,
  ICON_ZOOM,
  INCIDENT_UI,
  MAP_CAMERA,
  MAP_COLORS,
  SCENE_KEYS,
  VEHICLE_RENDER,
  minigameSceneKey,
} from '../core/config.js';
import { iconBoost } from '../core/assetManifest.js';
import { eventBus, gameClock } from '../core/index.js';
import { createSeededRng } from '../core/seededRng.js';
import { DispatchSystem } from '../systems/DispatchSystem.js';
import { CameraSystem } from '../systems/CameraSystem.js';
import { EscalationSystem } from '../systems/EscalationSystem.js';
import { FireSystem } from '../systems/FireSystem.js';
import { FxLayers } from '../systems/FxLayers.js';
import { FleetSystem } from '../systems/FleetSystem.js';
import { GreenWaveSystem } from '../systems/GreenWaveSystem.js';
import { HazardSystem } from '../systems/HazardSystem.js';
import { IncidentSystem } from '../systems/IncidentSystem.js';
import { MinigameManager } from '../systems/MinigameManager.js';
import { CommsSystem } from '../systems/CommsSystem.js';
import { LprSystem } from '../systems/LprSystem.js';
import { PowerGrid } from '../systems/PowerGrid.js';
import { SensorSystem } from '../systems/SensorSystem.js';
import { ZoneMap } from '../world/zones.js';
import { ZoneOverlay } from './city/ZoneOverlay.js';
import { RadioSystem } from '../systems/RadioSystem.js';
import { ScoringSystem } from '../systems/ScoringSystem.js';
import { ShiftRunner } from '../systems/ShiftRunner.js';
import { SlowMotion } from '../systems/SlowMotion.js';
import { WeatherSystem } from '../systems/WeatherSystem.js';
import { buildTimeline } from '../systems/shiftTimeline.js';
import { applyVehicleEffects } from '../systems/Upgrades.js';
import { MINIGAME_TYPES } from '../minigames/index.js';
import { DispatchHud } from '../ui/DispatchHud.js';
import { MapHud } from '../ui/MapHud.js';
import { MinigameDebugPanel } from '../ui/MinigameDebugPanel.js';
import { Pathfinder } from '../world/Pathfinder.js';
import { TrafficModel } from '../world/TrafficModel.js';
import { CameraMarker } from './city/CameraMarker.js';
import { CameraPreviews } from './city/CameraPreviews.js';
import { CityMapRenderer } from './city/CityMapRenderer.js';
import { DispatcherFilter } from './city/DispatcherFilter.js';
import { FireRenderer } from './city/FireRenderer.js';
import { IncidentMarker } from './city/IncidentMarker.js';
import { MapCameraController } from './city/MapCameraController.js';
import { TrafficOverlay } from './city/TrafficOverlay.js';
import { UiBridge } from './city/UiBridge.js';
import { VehicleSprite } from './city/VehicleSprite.js';
import { WeatherLayers } from './city/WeatherLayers.js';

export class CityScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.CITY);
  }

  init({ shiftId } = {}) {
    const shifts = this.registry.get('shifts');
    this.shift = shifts.find((s) => s.id === shiftId) ?? shifts[0];
    // Ulepszenia kupione w centrum działają na cały dyżur.
    this.campaign = this.registry.get('campaign');
    this.upgrades = this.campaign.effects();
  }

  create() {
    gameClock.setTimeScale(1);
    this.map = this.registry.get('cityMap');
    const ts = this.map.tileSize;
    this.cameras.main.setBackgroundColor(MAP_COLORS.background);

    this.mapRenderer = new CityMapRenderer(this, this.map);
    this.mapRenderer.onBaseDrawn = () => this.createDispatcherFilter();
    this.mapRenderer.draw();
    this.createFxLayers();
    this.createHud();
    this.cameraCtl = new MapCameraController(this, this.map.width * ts, this.map.height * ts, ts);
    this.hud = new MapHud();
    this.createDebugLayer();
    this.incidentLayer = this.add.container(0, 0); // pod pojazdami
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
    this.createHazards();
    this.createMinigames();
    this.createBridge();
    const { radio, balance } = this.registry.get('data');
    this.radio = new RadioSystem({ bus: eventBus, data: radio, cfg: balance.audio.radio });
    this.createShift();

    this.hoverDistrictId = undefined;
    this.hoverTile = null;
    this.input.on('pointermove', (p) => this.updateHover(p));
    this.input.on('gameout', () => this.setHover(null, null));
    this.input.on('pointerup', (p) => this.onPointerUp(p));

    for (const [layer, key] of Object.entries(FX_LAYERS.keys)) {
      this.input.keyboard.addKey(key, true).on('down', () => this.fxLayers.toggle(layer));
    }
    this.input.keyboard.addKey(DEBUG_KEY, true).on('down', () => this.toggleDebug());
    this.input.keyboard.addKey(DEBUG_BLOCK_KEY).on('down', () => this.toggleBlockAtCursor());
    this.input.keyboard.addKey(DEBUG_INCIDENT_KEY).on('down', () => this.spawnDebugIncident());
    this.input.keyboard
      .addKey(DEBUG_MINIGAME_KEY, true)
      .on('down', () => this.minigamePanel.toggle());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      gameClock.setTimeScale(1);
      this.shiftRunner.destroy();
      this.power.destroy();
      this.sensors.destroy();
      this.zoneOverlay?.destroy();
      this.weatherSystem.destroy();
      this.scoring.destroy();
      this.radio.destroy();
      this.hud.destroy();
      this.minigamePanel.destroy();
      this.minigames.destroy();
      this.bridge.destroy();
      this.dispatchHud.destroy();
      eventBus.off('ui:layout', this.onLayout);
      this.cameraPreviews.destroy();
      this.fxLayers.destroy();
      this.weather.destroy();
      this.dispatcherFilter.destroy();
      this.cameraSystem.destroy();
      this.fireRenderer.destroy();
      this.fire.destroy();
      this.hazards.destroy();
      this.trafficOverlay.destroy();
      this.dispatch.destroy();
      this.fleet.destroy();
      for (const [name, fn] of this.busHandlers) eventBus.off(name, fn);
    });

    eventBus.emit('map:loaded', {
      width: this.map.width,
      height: this.map.height,
      districts: this.map.districts.map(({ id, name }) => ({ id, name })),
    });
  }

  // Przebieg dyżuru: komunikaty, pogoda, statystyki; koniec -> ekran podsumowania.
  createShift() {
    const { balance } = this.registry.get('data');
    // Awarie zasilania z harmonogramu dyżuru: światła, kamery, trasy i Zielona Fala.
    this.power = new PowerGrid({
      map: this.map,
      incidents: this.incidents,
      bus: eventBus,
      cfg: balance.power,
      outages: this.timeline.outages,
      lights: this.traffic.lights,
      cameras: this.cameraSystem,
      pathfinder: this.pathfinder,
      fleet: this.fleet,
    });
    this.greenWave.power = this.power;
    this.createZones();
    this.traffic.addModifier(this.power);
    this.scoring = new ScoringSystem({
      incidents: this.incidents,
      bus: eventBus,
      cfg: balance.scoring,
    });
    this.shiftRunner = new ShiftRunner({
      shift: this.shift,
      timeline: this.timeline,
      incidents: this.incidents,
      bus: eventBus,
      cfg: balance.shifts,
      scoring: this.scoring,
      power: this.power,
      pending: [this.sensors, this.lpr],
    });
    this.onShiftEnded = (result) => this.scene.start(SCENE_KEYS.DEBRIEF, { result });
    eventBus.on('shift:ended', this.onShiftEnded);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      eventBus.off('shift:ended', this.onShiftEnded),
    );
    this.shiftRunner.start();
    eventBus.emit('budget:changed', {
      total: this.campaign.budget,
      delta: 0,
      reason: 'shiftStart',
    });
  }

  // Czujniki IoT, łączność w tunelu i LPR (strefy z data/zones.json, zdarzenia z pliku dyżuru).
  createZones() {
    const data = this.registry.get('data');
    const { balance } = data;
    const shift = this.shift;
    this.zones = new ZoneMap(data.zones);
    this.comms = new CommsSystem({
      zones: this.zones,
      incidents: this.incidents,
      bus: eventBus,
      cfg: balance.comms,
      fleet: this.fleet,
      relays: { available: shift.comms?.relaysAvailable, active: shift.comms?.active },
    });
    // Tunel odcina łączność tylko w dyżurach, które to zapowiadają (sekcja "comms").
    if (shift.comms) this.fleet.comms = this.comms;
    this.sensors = new SensorSystem({
      zones: this.zones,
      incidents: this.incidents,
      bus: eventBus,
      cfg: balance.sensors,
      events: this.timeline.sensorEvents,
    });
    this.bridge.attachSensors(this.sensors);
    this.lpr = new LprSystem({
      incidents: this.incidents,
      bus: eventBus,
      cfg: balance.lpr,
      cameras: this.cameraSystem,
      findRoute: async (from, to) => (await this.pathfinder.findPath(from, to))?.path ?? null,
      vehicles: shift.lpr?.vehicles ?? [],
      enabled: this.upgrades.features.includes('lpr'),
    });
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
      onMenu: () => this.scene.start(SCENE_KEYS.MENU),
    });
    this.bridge.publish();
  }

  createFleet() {
    const data = this.registry.get('data');
    this.pathfinder = new Pathfinder(this.map, eventBus);
    this.traffic = new TrafficModel({
      map: this.map,
      trafficBalance: data.balance.traffic,
      reliefFraction: data.balance.greenWave.congestionRelief,
    });
    this.fleet = new FleetSystem({
      map: this.map,
      pathfinder: this.pathfinder,
      vehicleSpecs: applyVehicleEffects(data.vehicles, this.upgrades),
      dispatchBalance: data.balance.dispatch,
      bus: eventBus,
      clock: gameClock,
      traffic: this.traffic,
    });
    // Pogoda dyżuru: wolniejsze pojazdy na zakrętach i skrzyżowaniach, krótszy zasięg kamer.
    this.weatherSystem = new WeatherSystem({
      balance: data.balance.weather,
      map: this.map,
      bus: eventBus,
    });
    this.traffic.addModifier(this.weatherSystem);
    this.greenWave = new GreenWaveSystem({
      fleet: this.fleet,
      balance: data.balance.greenWave,
      bus: eventBus,
      clock: gameClock,
    });
    this.vehicleSprites = this.fleet
      .spawnFromDepots(this.shift.start.units)
      .map((v) => new VehicleSprite(this, v, this.map.tileSize));
    this.selectedUnitId = null;
  }

  createIncidents() {
    const data = this.registry.get('data');
    // Dyżur: zgłoszenia tylko z harmonogramu (bez losowego dopływu), ziarno z pliku dyżuru.
    this.timeline = buildTimeline(
      this.shift,
      createSeededRng(this.shift.seed),
      data.balance.shifts.defaultSenders,
    );
    this.incidents = new IncidentSystem({
      incidentData: data.incidents,
      balance: { ...data.balance.incidents, randomSpawn: false },
      map: this.map,
      bus: eventBus,
      clock: gameClock,
      rng: createSeededRng(this.shift.seed + 1),
      schedule: this.timeline.incidents,
    });
    this.dispatch = new DispatchSystem({
      fleet: this.fleet,
      incidents: this.incidents,
      pathfinder: this.pathfinder,
      bus: eventBus,
    });
    this.incidentMarkers = new Map();
    this.selectedIncidentId = null;
    this.panelRefreshMs = 0;
    this.busHandlers = [
      ['incident:created', ({ id }) => this.addMarker(id)],
      ['incident:resolved', ({ id }) => this.removeMarker(id)],
      ['incident:focus', (e) => this.focusIncident(e)],
    ];
    for (const [name, fn] of this.busHandlers) eventBus.on(name, fn);
  }

  // Pożary, eskalacja i blokady dróg po kolizjach.
  createHazards() {
    const { balance } = this.registry.get('data');
    this.fire = new FireSystem({
      map: this.map,
      bus: eventBus,
      clock: gameClock,
      incidents: this.incidents,
      balance: balance.fire,
      rng: createSeededRng(balance.fire.seed),
    });
    this.escalation = new EscalationSystem({ incidents: this.incidents, bus: eventBus });
    this.hazards = new HazardSystem({
      incidents: this.incidents,
      pathfinder: this.pathfinder,
      map: this.map,
      bus: eventBus,
      balance: balance.collision,
    });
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
    const { balance } = this.registry.get('data');
    this.minigames = new MinigameManager({
      bus: eventBus,
      incidents: this.incidents,
      fleet: this.fleet,
      fire: this.fire,
      slowMotion: new SlowMotion({ clock: gameClock, balance }),
      balance,
      launcher: {
        open: (type, params) => this.scene.launch(minigameSceneKey(type), params),
        close: (type) => this.scene.stop(minigameSceneKey(type)),
      },
    });
    this.minigamePanel = new MinigameDebugPanel({
      types: MINIGAME_TYPES,
      getIncidentId: () => this.selectedIncidentId,
      onStart: (type) => this.minigames.start({ type, incidentId: this.selectedIncidentId }),
    });
    const handlers = [
      [
        'minigame:start',
        () => {
          this.cameraCtl.locked = true;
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
    const data = this.registry.get('data');
    this.cameraSystem = new CameraSystem({
      cameraData: data.cameras,
      map: this.map,
      incidents: this.incidents,
      bus: eventBus,
      enabledSlots: [...new Set([...this.shift.start.cameras, ...this.campaign.cameraSlots])],
      bonus: { fovDeg: this.upgrades.cameraFovDeg, rangeTiles: this.upgrades.cameraRangeTiles },
    });
    const applyWeather = () =>
      this.cameraSystem.setRangeMultiplier(this.weatherSystem.cameraRangeMultiplier());
    eventBus.on('weather:changed', applyWeather);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      eventBus.off('weather:changed', applyWeather),
    );
    const coneLayer = this.add.container(0, 0);
    const iconLayer = this.add.container(0, 0);
    this.children.moveBelow(coneLayer, this.incidentLayer); // stożki pod zgłoszeniami
    this.cameraMarkers = new Map(
      this.cameraSystem.cameras.map((c) => [
        c.id,
        new CameraMarker(this, coneLayer, iconLayer, c, this.map),
      ]),
    );
    this.cameraPreviews = new CameraPreviews({
      scene: this,
      panel: this.dispatchHud.cameraPanel,
      tileSize: this.map.tileSize,
      ignored: [coneLayer, this.dispatcherFilter.overlay, ...this.weather.objects],
      onChange: (id, open) => this.cameraMarkers.get(id)?.setSelected(open),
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

  spawnDebugIncident() {
    if (!this.debugOn || this.minigames.isActive) return;
    const inc = this.incidents.spawn();
    if (inc) eventBus.emit('incident:focus', { id: inc.id, source: 'list' });
  }

  update(time, delta) {
    this.cameraCtl.update(delta);
    this.minigames.update(delta);
    this.fleet.update(delta);
    this.greenWave.update(delta);
    this.incidents.update(delta);
    this.power.update();
    this.comms.update();
    this.sensors.update();
    this.lpr.update();
    this.zoneOverlay?.sync(time);
    if (!this.minigames.isActive) this.shiftRunner.update();
    this.escalation.update();
    this.fire.update(delta);
    this.fireRenderer.sync();
    this.applyIconBoost();
    this.weather.sync(delta);
    for (const s of this.vehicleSprites) s.sync(time, delta);
    this.trafficOverlay.sync(time);
    for (const m of this.incidentMarkers.values()) m.sync(time);
    for (const m of this.cameraMarkers.values()) m.sync(time);
    this.cameraPreviews.update();
    this.panelRefreshMs += delta;
    if (this.panelRefreshMs >= INCIDENT_UI.refreshMs) {
      this.panelRefreshMs = 0;
      this.cameraSystem.revealThroughPreviews(this.cameraPreviews.open.keys());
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
    for (const m of this.cameraMarkers.values()) m.setBoost(boost);
    for (const m of this.incidentMarkers.values()) m.setBoost(boost);
  }

  // Klik w ikonę zgłoszenia wybiera je. Debug (F3): klik w pojazd zaznacza,
  // klik w mapę wysyła zaznaczony pojazd.
  onPointerUp(pointer) {
    // Puszczenie przycisku nad panelem HTML też trafia do Phasera - pomijamy.
    if (this.minigames.isActive) return;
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
        this.greenWave.activate(intersectionId);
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
    if (target) this.fleet.dispatch(this.selectedUnitId, target);
  }

  // Klik w przekaźnik tunelu uruchamia go; klik w wykryty pojazd LPR ostrzega służby.
  handleZoneClick(world) {
    const relay = this.zoneOverlay?.relayAt(world.x, world.y);
    if (relay) {
      const result = this.comms.activate(relay.id);
      if (!result.ok) eventBus.emit('relay:rejected', { relayId: relay.id, reason: result.reason });
      return true;
    }
    const vehicle = this.zoneOverlay?.lprVehicleAt(world.x, world.y);
    if (!vehicle) return false;
    const result = this.lpr.warn(vehicle.id);
    if (!result.ok) eventBus.emit('lpr:rejected', { vehicleId: vehicle.id, reason: result.reason });
    return true;
  }

  selectUnit(unitId) {
    this.selectedUnitId = unitId;
    for (const s of this.vehicleSprites) s.setSelected(s.vehicle.id === unitId);
  }

  toggleBlockAtCursor() {
    const t = this.hoverTile;
    if (!this.debugOn || !t || this.minigames.isActive) return;
    if (!this.pathfinder.unblockTile(t.x, t.y)) this.pathfinder.blockTile(t.x, t.y);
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
