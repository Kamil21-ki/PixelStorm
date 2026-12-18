// Stałe techniczne silnika (nie balans gry - ten żyje w data/balance.json).
export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const BACKGROUND_COLOR = '#0b0f1a';
export const TEXT_COLOR = '#e6edf7';
export const ACCENT_COLOR = '#3ddc97';
export const FONT_FAMILY = 'Segoe UI, sans-serif';

export const SCENE_KEYS = { BOOT: 'Boot', MENU: 'Menu', CITY: 'City' };

export const ASSET_KEYS = { CITY_MAP: 'map.city' };

// Kamera mapy (UX, nie balans).
export const MAP_CAMERA = {
  panSpeedPx: 600, // px/s przy zoomie 1
  zoomMin: 0.5,
  zoomMax: 3,
  zoomStep: 1.15, // mnożnik na jedno kliknięcie kółka
  boundsMarginTiles: 4,
  dragThresholdPx: 4,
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
  depot: { fire: 0xff5d5d, ambulance: 0xf2f5fa, police: 0x4da3ff },
  intersection: 0xffc857,
  cameraSlot: 0x8a96b0,
  debugGrid: 0xffffff,
  debugGridAlpha: 0.08,
  debugCursor: 0xffc857,
  debugLabelText: '#0b0f1a',
  debugLabelBg: '#ffc857',
};

export const DEBUG_KEY = 'F3';

// Wymagane pola plików data/*.json (ścieżki z kropką dla zagnieżdżeń).
export const DATA_SCHEMAS = {
  balance: [
    'greenWaveTimeReduction',
    'minigameDurationSec.min',
    'minigameDurationSec.max',
    'slowMotionScale',
  ],
};
