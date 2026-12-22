// Stałe techniczne silnika (nie balans gry - ten żyje w data/balance.json).
import { PALETTES, activePalette } from './palettes.js';

export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const BACKGROUND_COLOR = '#0b0f1a';
export const TEXT_COLOR = '#e6edf7';
export const ACCENT_COLOR = '#3ddc97';
export const FONT_FAMILY = 'Segoe UI, sans-serif';

export const SCENE_KEYS = {
  BOOT: 'Boot',
  MENU: 'Menu',
  BRIEFING: 'Briefing',
  CITY: 'City',
  DEBRIEF: 'Debrief',
  UPGRADES: 'Upgrades',
  SHIFT_SELECT: 'ShiftSelect',
  CREDITS: 'Credits',
  CHALLENGE_RESULT: 'ChallengeResult',
};

// Klucz zapisu postępu kampanii (localStorage).
export const SHIFT_PROGRESS_KEY = 'nexus.shiftProgress.v1';

export const ASSET_KEYS = { CITY_MAP: 'map.city' };

// Kamera mapy (UX, nie balans).
export const MAP_CAMERA = {
  panSpeedPx: 600, // px/s przy zoomie 1
  zoomMin: 0.5,
  zoomMax: 3,
  zoomStep: 1.15, // mnożnik na jedno kliknięcie kółka
  boundsMarginTiles: 4,
  dragThresholdPx: 4,
  focusPanMs: 450, // centrowanie na zgłoszeniu
};

// Paleta "tryb dyspozytorski" - ciemna, stonowana.
export const MAP_COLORS = {
  background: 0x070a12,
  terrain: { grass: 0x111a1c, water: 0x0b1e33, plaza: 0x151a24 },
  road: { street: 0x2a3142, avenue: 0x343c50, bridge: 0x3b4254 },
  roadEdge: 0x1d2230,
  bridgeRail: 0x6b7894,
  building: { office: 0x1e2a44, residential: 0x2a2433, public: 0x1f3330 },
  buildingEdge: 0x3a4766,
  districtBorder: 0x3ddc97,
  districtBorderAlpha: 0.25,
  districtHoverFill: 0x3ddc97,
  districtHoverAlpha: 0.08,
  districtHoverBorderAlpha: 0.9,
  intersection: 0xffc857,
  cameraSlot: 0x8a96b0,
  camera: 0x4da3ff,
  cameraEdge: 0x0b0f1a,
  cameraSelected: 0xffffff,
  cameraConeAlpha: 0.14,
  cameraConeBorderAlpha: 0.55,
  debugGrid: 0xffffff,
  debugGridAlpha: 0.08,
  debugCursor: 0xffc857,
  debugLabelText: '#0b0f1a',
  debugLabelBg: '#ffc857',
  vehicle: { fire: 0xff5d5d, ambulance: 0xf2f5fa, police: 0x4da3ff },
  vehicleSelected: 0xffc857,
  debugPathAlpha: 0.8,
  blockedTile: 0xff3b3b,
  blockedTileAlpha: 0.45,
  trafficLight: { green: 0x3ddc97, yellow: 0xffc857, red: 0xff3b3b, off: 0x3a4152 },
  cameraOffline: 0xff3b3b,
  cameraOfflineAlpha: 0.4,
  greenWave: 0x3ddc97,
  routeLine: 0xff3b3b,
};

// Zachowanie wizualne pojazdów (rozmiar sprite'a wynika z assets/manifest.json).
export const VEHICLE_RENDER = {
  beaconBlinkMs: 250,
  turnRate: 12, // szybkość wygładzania obrotu (1/s)
  selectRadiusTiles: 0.8,
  pathLineWidth: 3,
  // Tryb dla zaburzeń widzenia barw: podpis stanu nad wozem (px świata).
  stateLabelFontPx: 11,
  stateLabelOffsetPx: 18,
};

export const CIVILIAN_RENDER = {
  turnRate: 10, // szybkość wygładzania obrotu auta (1/s)
  waitAlpha: 0.85, // krycie auta czekającego na czerwonym
};

export const DEBUG_KEY = 'F3';
export const DEBUG_BLOCK_KEY = 'B';
export const DEBUG_INCIDENT_KEY = 'N';
export const DEBUG_MINIGAME_KEY = 'F4';
export const DEBUG_BALANCE_KEY = 'F8';

// Mapa cieplna (UX, nie balans; promień i progi są w balance.heatmap). Rampa od chłodnego do gorącego.
export const HEATMAP_UI = {
  depth: 18,
  stops: [
    { at: 0, color: 0x2a6bff },
    { at: 0.35, color: 0x2fd1c5 },
    { at: 0.6, color: 0xffd23f },
    { at: 0.8, color: 0xff8a2a },
    { at: 1, color: 0xff2a2a },
  ],
  minAlpha: 0.15,
  maxAlpha: 0.7,
  minShare: 0.04, // poniżej 4% maksimum plama jest niewidoczna
  legendLabels: { cold: 'rzadko', hot: 'często' },
  deadZoneColor: 0xff5d5d,
  scopes: ['shift', 'campaign'],
  scopeLabels: { shift: 'Ten dyżur', campaign: 'Cała kampania' },
};

// Klucz sceny-nakładki minigry; typ z balance.minigames.types.
export const minigameSceneKey = (type) => `Minigame:${type}`;

// Nakładka minigry (UX, nie balans).
export const MINIGAME_UI = {
  depth: 1000,
  timerBar: { width: 520, height: 10, y: 36, bg: 0x1d2230, fill: 0x3ddc97, warn: 0xff5d5d },
  warnRatio: 0.25, // ostatnie 25% czasu: pasek na czerwono
  titleFont: '28px',
  hintFont: '16px',
  buttonFont: '24px',
  buttonPad: { x: 28, y: 14 },
  buttonWin: '#3ddc97',
  buttonLose: '#ff5d5d',
  hintText: 'przerwij (porażka z karą)',
};

// Taktyczne gaszenie: układ nakładki (px) i kolory; liczby rozgrywki są w balance.json.
export const FIREFIGHT_UI = {
  building: { x: 40, y: 110, w: 720, h: 540, fill: 0x1a2236, edge: 0x4a5878 },
  side: { x: 800, y: 110, w: 440, h: 540, fill: 0x10151f, alpha: 0.94, pad: 16 },
  fireColors: [0xff7a1a, 0xffb02e, 0xff4a1a],
  flickerMs: 90,
  hotspotMaxRadius: 34,
  nozzle: { x: 400, y: 640 },
  streamWidth: 6,
  tankBar: { w: 220, h: 12, bg: 0x1d2230 },
  plan: { x: 840, y: 190, w: 360, h: 220, fill: 0x1a2236, edge: 0x4a5878 },
  exit: { w: 70, h: 26, ok: 0x3ddc97, blocked: 0xff5d5d, idle: 0x8a96b0 },
  smokeColor: 0x6b7280,
  groupDot: 8,
  distressButton: { x: 1020, y: 590, color: '#ff3b3b' },
  stepperButton: '#8a96b0',
};

// Skaner wideo AI: układ nakładki (px) i kolory; liczby rozgrywki są w balance.json.
export const VIDEOSCAN_UI = {
  view: { x: 40, y: 110, w: 720, h: 540 },
  side: { x: 800, y: 110, w: 440, h: 540, fill: 0x10151f, alpha: 0.94, pad: 16 },
  ground: 0x2a3142,
  road: 0x3b4254,
  roadMark: 0xc9d1e6,
  edge: 0x4a5878,
  vehicle: { long: 46, short: 24, colors: [0x8a96b0, 0xc9d1e6, 0x6b7a99] },
  objectRadius: 11,
  objectIconPx: 32, // ikona obiektu (sprite) zamiast kółka
  boxHalf: 24,
  box: 0x4aa8ff,
  selected: 0xffffff,
  ok: 0x3ddc97,
  bad: 0xff5d5d,
  flickerMs: 120,
  scanMs: 2600,
};

// Ratownictwo techniczne: układ nakładki (px) i kolory; liczby rozgrywki są w balance.json.
export const RESCUE_UI = {
  view: { x: 40, y: 110, w: 720, h: 540 },
  side: { x: 800, y: 110, w: 440, h: 540, fill: 0x10151f, alpha: 0.94, pad: 16 },
  ground: 0x2a3142,
  edge: 0x4a5878,
  bodyWidthPx: 240, // szerokość nadwozia; długość = szerokość * vehicle.length
  wheel: { w: 54, h: 16, color: 0x161a24, hitRadius: 0.16, chocked: 0x3ddc97 },
  seatDotRadius: 7,
  pillarRadius: 7,
  zoneColors: { victim: 0xff5d5d, wiring: 0xffc857, airbag: 0xff8c42 },
  zoneAlpha: 0.28,
  damageColor: 0x14161d,
  damageAlpha: 0.45,
  batteryColor: 0xffc857,
  ok: 0x3ddc97,
  bad: 0xff5d5d,
  marked: 0x4aa8ff,
  stateColors: { stable: '#3ddc97', serious: '#ffc857', critical: '#ff5d5d', dead: '#8a96b0' },
  sparkColors: { clean: 0x3ddc97, hazard: 0xff5d5d, miss: 0x8a96b0 },
};

// Kolory powagi zgłoszenia 1-5 (mapa i panele HTML).
export const SEVERITY_COLORS = PALETTES.standard.severity;
export const severityColor = (severity) => {
  const colors = activePalette().severity; // paleta zależy od trybu dla osób z zaburzeniami widzenia barw
  return colors[Math.min(colors.length, Math.max(1, severity)) - 1];
};

// Ikona zgłoszenia (rozmiar pinezki wynika z assets/manifest.json).
export const INCIDENT_RENDER = {
  selectedColor: 0xffffff,
  areaFillAlpha: 0.12,
  areaBorderAlpha: 0.7,
  pulseMs: 900, // puls ikony, dopóki nikt nie jedzie
  pulseScale: 0.25,
  hitRadiusTiles: 0.8,
  // Tryb dla zaburzeń widzenia barw: podpis stanu pod pinezką (stan nie tylko kolorem).
  stateLabelFontPx: 11,
  stateLabelOffsetPx: 3,
  stateLabels: {
    reported: 'ZGŁOSZENIE',
    detected: 'POTWIERDZONE',
    dispatched: 'W DRODZE',
    onScene: 'NA MIEJSCU',
    resolved: 'ZAKOŃCZONE',
    failed: 'PORAŻKA',
  },
};

// Ogień i dym (cząsteczki). Indeks tablic = intensywność 0-3.
export const FIRE_RENDER = {
  maxAliveFire: 30, // twardy limit żywych cząsteczek na emiter (ogień)
  maxAliveSmoke: 20, // jw. (dym)
  fireFrequencyMs: [0, 220, 110, 55],
  fireQuantity: [0, 1, 2, 3],
  smokeFrequencyMs: [0, 0, 260, 140], // dym od intensywności 2
  smokeQuantity: [0, 0, 1, 2],
  fireLifespanMs: { min: 350, max: 750 },
  smokeLifespanMs: { min: 1200, max: 2200 },
  fireRisePx: { min: 18, max: 45 },
  smokeRisePx: { min: 12, max: 30 },
  driftPx: 10,
  fireScale: { start: 0.9, end: 0.1 },
  smokeScale: { start: 0.6, end: 1.8 },
  fireAlpha: { start: 0.85, end: 0 },
  smokeAlpha: { start: 0.35, end: 0 },
  zoneTiles: 0.6, // rozrzut cząsteczek w obrębie kafla
  fireColor: 0xff7a1a,
  fireCoreColor: 0xffd24a,
  smokeColor: 0x6b7280,
  overflowColor: 0xff7a1a,
  overflowAlphaPerLevel: 0.22,
  depth: 5,
  smokeDepth: 6,
};

// Kamery AI: rysunek stożków i ikon (kafle), podglądy na żywo (piksele gry).
export const CAMERA_RENDER = {
  iconTiles: 0.5,
  hitRadiusTiles: 0.7,
  coneRays: 40, // promienie na cały kąt widzenia (gładkość stożka)
};

export const DRONE_RENDER = {
  rotorBlinkMs: 90,
  routeAlpha: 0.45,
};

// Strefy specjalne na mapie: kolory (0xRRGGBB), rozmiary w kaflach.
export const ZONE_RENDER = {
  colors: {
    industrial: 0xff9f43,
    tunnel: 0x6c8cff,
    dead: 0x000000,
    relayIdle: 0x8a8f98,
    relayBusy: 0xffd23f,
    relayOn: 0x4cc38a,
    green: 0x4cc38a,
    yellow: 0xffd23f,
    red: 0xff4d4d,
    lpr: 0xd68cff,
  },
  zoneFillAlpha: 0.08,
  deadAlpha: 0.35,
  sensorRadiusTiles: 0.22,
  relayRadiusTiles: 0.3,
  hitRadiusTiles: 0.7,
  lprRadiusTiles: 0.28,
  pulseMs: 500,
};

// Podglądy kamer: liczba i rozmiar miejsc wynikają z układu HTML (prawa kolumna).
export const CAMERA_PREVIEW = {
  fillRatio: 1.15, // ile zasięgu kamery mieści się w krótszym boku podglądu
  backgroundColor: '#05070d',
};

// Interfejs dyspozytorski (UX, nie balans; prędkości czasu w balance.json -> timeSpeeds).
export const HUD_UI = {
  radioLogMax: 80, // wpisów w dzienniku radiowym
  newAlertMs: 8000, // jak długo nowe zgłoszenie miga na liście
  rightColumn: { minPx: 250, maxPx: 340, vw: 0.18, maxCanvasShare: 0.45 },
};

// Panel zgłoszeń (UX, czas rzeczywisty).
export const INCIDENT_UI = {
  closedKeepMs: 8000, // jak długo zamknięte zgłoszenie zostaje na liście
  refreshMs: 250, // odświeżanie liczników czasu
};

// Samouczek (UX, nie balans): nakładka z podświetleniem i dymkiem.
export const TUTORIAL_UI = {
  bubbleWidthPx: 340,
  bubbleGapPx: 16, // odstęp dymka od podświetlenia
  viewportMarginPx: 12,
  highlightPadPx: 8,
  mapHighlightTiles: 1.5, // promień podświetlenia celu na mapie (w kaflach)
  mapHighlightMinPx: 24,
  anchors: ['bottom-right', 'top-right', 'bottom-left', 'top-left'],
  defaultAnchor: 'bottom-right',
  mapTargets: ['incident', 'camera', 'intersection'],
};

const VEHICLE_TYPES = ['fireTruck', 'ambulance', 'policeCar'];
const VEHICLE_FIELDS = [
  'name',
  'service',
  'speed',
  'acceleration',
  'crew',
  'capabilities',
  'cost',
  'resources',
];

// Wymagane pola plików data/*.json (ścieżki z kropką dla zagnieżdżeń).
export const DATA_SCHEMAS = {
  quiz: ['sources', 'questions'],
  balance: [
    'quiz.questionsPerShift',
    'quiz.budgetPerCorrect',
    'quiz.maxRecords',
    'greenWaveTimeReduction',
    'minigameDurationSec.min',
    'minigameDurationSec.max',
    'slowMotionScale',
    'timeSpeeds',
    'minigames.slowMotionTweenMs',
    'minigames.dimAlpha',
    'minigames.penalties.abort',
    'minigames.penalties.timeout',
    'minigames.types',
    'minigames.penalties.wrongAgent',
    'minigames.penalties.wrongExit',
    'minigames.penalties.distressMissed',
    'minigames.types.firefight.durationSec',
    'minigames.types.firefight.matrix',
    'minigames.types.firefight.agents',
    'minigames.types.firefight.units',
    'minigames.types.firefight.fight',
    'minigames.types.firefight.evacuation',
    'minigames.types.firefight.distress',
    'minigames.types.firefight.scoring.weights',
    'minigames.types.firefight.scoring.winScore',
    'dispatch.baseVehicleSpeed',
    'riskModel.blockTiles',
    'riskModel.weights',
    'riskModel.patrol.stationSec',
    'resources.lowPct',
    'resources.refillSec',
    'resources.fatigue.max',
    'dispatch.unitReturnDelaySec',
    'shifts.overtimeGraceSec',
    'shifts.defaultSenders.radio',
    'shifts.defaultSenders.witness',
    'saves.autosaveIntervalSec',
    'scoring.maxScore',
    'scoring.pointsPerPersonSaved',
    'scoring.weights',
    'scoring.reaction.fastSec',
    'scoring.reaction.slowSec',
    'scoring.dispatch.wrongUnitPenalty',
    'scoring.infrastructure.lossCap',
    'scoring.verdicts',
    'scoring.budget.startingBudget',
    'scoring.budget.perStar',
    'scoring.budget.perScorePoint',
    'scoring.budget.replayFraction',
    'hospitals.initialOccupancy',
    'hospitals.treatmentSec.general',
    'hospitals.treatmentSec.trauma',
    'hospitals.treatmentSec.burn',
    'hospitals.fit.match.treatmentFactor',
    'hospitals.fit.partial.treatmentFactor',
    'hospitals.fit.mismatch.treatmentFactor',
    'scoring.transport.weight',
    'scoring.transport.timeWeight',
    'scoring.transport.fitCredit',
    'scoring.transport.delivery.fastSec',
    'scoring.transport.delivery.slowSec',
    'incidents.randomSpawn',
    'incidents.spawnIntervalSec',
    'incidents.spawnIntervalJitterSec',
    'incidents.maxActive',
    'incidents.onSceneResolveSec',
    'incidents.chainRadiusTiles',
    'weather.fog.cameraRangeMultiplier',
    'weather.fog.speedMultiplier',
    'weather.fog.cornerSpeedMultiplier',
    'weather.rain.cameraRangeMultiplier',
    'weather.rain.speedMultiplier',
    'weather.rain.cornerSpeedMultiplier',
    'power.repairTemplateId',
    'power.darkIntersectionSpeedMultiplier',
    'power.darkZoneRadiusTiles',
    'power.darkRoutePenalty',
    'sensors.alertWarnWindowSec',
    'sensors.redEscalationScale',
    'sensors.fastReactionSec',
    'sensors.warnSavedFraction',
    'sensors.warnedTimeLimitMultiplier',
    'comms.deadDepthTiles',
    'comms.relayRadiusTiles',
    'comms.relayActivationSec',
    'lpr.tilesPerSec',
    'lpr.impactRadiusTiles',
    'lpr.consequenceTemplateId',
    'cameras.maxPreviews',
    'heatmap.blurRadiusTiles',
    'heatmap.hotspotCount',
    'heatmap.hotspotSeparationTiles',
    'heatmap.deadZoneRadiusTiles',
    'heatmap.deadZoneMaxCoverage',
    'heatmap.maxStoredPerShift',
    'fire.seed',
    'fire.tickSec',
    'fire.baseSpreadChance',
    'fire.intensityFactor',
    'fire.roadJumpFactor',
    'fire.growChance',
    'fire.maxIntensity',
    'fire.initialIntensityBySeverity',
    'fire.suppressPerSecPerUnit',
    'fire.maxEmitters',
    'collision.blockRadiusTiles',
    'traffic.seed',
    'traffic.lightCycle.greenSec',
    'traffic.lightCycle.yellowSec',
    'traffic.lightCycle.offsetStepSec',
    'traffic.defaultPeriod',
    'traffic.periodMultiplier',
    'traffic.districtCongestion',
    'traffic.defaultCongestion',
    'traffic.segmentVariation',
    'traffic.maxCongestion',
    'greenWave.durationSec',
    'greenWave.cooldownSec',
    'greenWave.maxActive',
    'greenWave.congestionRelief',
    'greenWave.releaseAfterPassSec',
    'greenWave.calibration.routes',
    'greenWave.calibration.seed',
    'greenWave.calibration.toleranceReduction',
    'audio.defaults',
    'audio.intensity',
    'audio.radio.approachEtaSec',
    'audio.sounds',
    'audio.ambient',
    'audio.events',
    'audio.voice',
  ],
  upgrades: ['branches', 'nodes', 'placementSlots'],
  radio: ['fallbacks', 'topics'],
  zones: ['zones'],
  'mass-events': ['types', 'events', 'announceLeadSec'],
  tutorial: ['shiftId', 'steps'],
  credits: ['team', 'ai.used', 'ai.statement'],
  drones: [
    'base',
    'count',
    'speedTilesPerSec',
    'visionRangeTiles',
    'fovDeg',
    'scanDegPerSec',
    'batterySec',
    'rechargeSec',
    'generalAttributes',
  ],
  cameras: ['defaults.directionDeg', 'defaults.fovDeg', 'defaults.rangeTiles'],
  vehicles: VEHICLE_TYPES.flatMap((t) => VEHICLE_FIELDS.map((f) => `${t}.${f}`)),
  incidents: [
    'types.fire.name',
    'types.collision.name',
    'types.hazard.name',
    'types.technical.name',
    'templates',
  ],
};

// Sygnalizacja i Zielona Fala (rozmiary w kaflach, czasy w ms).
export const TRAFFIC_RENDER = {
  armLengthTiles: 0.32, // ramię znacznika świateł (poziome = oś A, pionowe = oś B)
  armWidthTiles: 0.12,
  waveIconRadiusTiles: 0.28,
  candidateRingTiles: 0.5,
  candidatePulseMs: 800,
  hitRadiusTiles: 0.7,
  routeLineWidth: 3,
  routeAlpha: 0.85,
  dashTiles: 0.35,
  gapTiles: 0.25,
  etaLabelOffsetPx: -22,
  etaLabelFont: '12px',
  toastMs: 1600,
  toastRisePx: 22,
  depth: 4,
  overlayDepth: 8,
};

// Komunikaty odrzuconej aktywacji Zielonej Fali (klucze z GREEN_WAVE_ERRORS).
export const GREEN_WAVE_MESSAGES = {
  unknownIntersection: 'Nieznane skrzyżowanie',
  notOnRoute: 'Skrzyżowanie poza trasą wozu',
  blackout: 'Brak zasilania sygnalizacji',
  alreadyActive: 'Fala już aktywna',
  cooldown: 'Skrzyżowanie odpoczywa',
  limit: 'Limit aktywnych fal',
};

// Spójny język barw ikon (tokeny w placeholderach z assets/manifest.json i w docs/art-guide.md):
// czerwony/niebieski = sygnały pojazdów, żółty/czerwony = czujniki, powaga = zielony -> czerwony.
const hex = (css) => Number.parseInt(css.slice(1), 16);
export const ICON_PALETTE = {
  'signal.red': 0xff3b3b,
  'signal.blue': 0x3b8bff,
  'sensor.warn': 0xffc857,
  'sensor.alarm': 0xff3b3b,
  'vehicle.fire': MAP_COLORS.vehicle.fire,
  'vehicle.ambulance': MAP_COLORS.vehicle.ambulance,
  'vehicle.police': MAP_COLORS.vehicle.police,
  'civ.1': 0xc9d1e6,
  'civ.2': 0x7fb069,
  'civ.3': 0xe0a458,
  'civ.4': 0x9b7fd1,
  camera: MAP_COLORS.camera,
  ink: 0x0b0f1a,
  paper: 0xffffff,
  'effect.glow': 0xffc878,
  'effect.fire': FIRE_RENDER.fireColor,
  'effect.fireCore': FIRE_RENDER.fireCoreColor,
  'effect.smoke': FIRE_RENDER.smokeColor,
  'effect.rain': 0xb8d4ff,
  'effect.fog': 0xc9d1e6,
  ...Object.fromEntries(SEVERITY_COLORS.map((c, i) => [`severity.${i + 1}`, hex(c)])),
};

// Placeholdery grafik: mnożnik rozdzielczości tekstury (czytelna etykieta przy zoomie).
export const PLACEHOLDER_RENDER = { scale: 4, labelMinPx: 7, borderPx: 1 };

// Ikony przy oddaleniu mapy: poniżej zoomu 1 rosną (maks. maxBoost), by przy 50% zoomu zostały czytelne.
export const ICON_ZOOM = { fullBelowZoom: 1, maxBoost: 1.6 };

// Warstwy efektów wizualnych (UX, nie balans). Klawisze w CityScene: F6 deszcz, F7 mgła, F8 tryb dyspozytorski.
export const FX_LAYERS = {
  keys: { rain: 'F6', fog: 'F7', dispatcher: 'F8' },
  depth: { rain: 20, fog: 19 },
  rainAlpha: 0.55,
  rainSpeedPxPerSec: { x: -90, y: 520 },
  fogAlpha: 0.32,
  fogSpeedPxPerSec: { x: 14, y: 4 },
  // Tryb dyspozytorski: ciemna nakładka na teren i budynki; ikony leżą ponad nią.
  dispatcherOverlay: { color: 0x05080f, alpha: 0.5 },
};

// Światła pojazdów: poświata pulsująca w rytmie migania (rozmiar w kaflach).
export const BEACON_GLOW = { tiles: 1.6, minAlpha: 0.25, maxAlpha: 0.85 };

// Stożek kamery z otwartym podglądem świeci mocniej i pulsuje.
export const CAMERA_CONE_HIGHLIGHT = {
  fillAlpha: 0.3,
  borderAlpha: 0.95,
  borderWidth: 2,
  pulseMs: 1400,
  pulseMin: 0.7,
};

// Odznaka powagi (cyfra 1-5) nad pinezką; przesunięcie w ułamkach wysokości pinezki.
export const SEVERITY_BADGE = { offsetX: 0.42, offsetY: -0.95 };
