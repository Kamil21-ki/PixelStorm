// Stałe techniczne silnika (nie balans gry - ten żyje w data/balance.json).
export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const BACKGROUND_COLOR = '#0b0f1a';
export const TEXT_COLOR = '#e6edf7';
export const ACCENT_COLOR = '#3ddc97';
export const FONT_FAMILY = 'Segoe UI, sans-serif';

export const SCENE_KEYS = { BOOT: 'Boot', MENU: 'Menu', CITY: 'City' };

// Wymagane pola plików data/*.json (ścieżki z kropką dla zagnieżdżeń).
export const DATA_SCHEMAS = {
  balance: [
    'greenWaveTimeReduction',
    'minigameDurationSec.min',
    'minigameDurationSec.max',
    'slowMotionScale',
  ],
};
