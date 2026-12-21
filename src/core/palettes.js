// Palety i preferencje wyglądu (czysty stan, ustawiany przez SettingsApplier).
// Wariant "deuteranopia": paleta Okabe-Ito (niebieski / żółty / pomarańcz) zamiast czerwono-zielonej.
export const PALETTES = {
  standard: {
    severity: ['#3ddc97', '#b5e04f', '#ffc857', '#ff8c42', '#ff3b3b'],
    signal: { green: 0x3ddc97, yellow: 0xffc857, red: 0xff3b3b },
    relay: { on: 0x4cc38a, busy: 0xffd23f, idle: 0x8a8f98 },
  },
  deuteranopia: {
    severity: ['#56b4e9', '#f0e442', '#e69f00', '#d55e00', '#cc79a7'],
    signal: { green: 0x56b4e9, yellow: 0xf0e442, red: 0xd55e00 },
    relay: { on: 0x56b4e9, busy: 0xf0e442, idle: 0x8a8f98 },
  },
};

// Tokeny CSS nadpisywane w trybie deuteranopii (muszą mieć kontrast AA na tłach paneli).
export const DEUTERANOPIA_CSS = {
  '--color-accent': '#56b4e9',
  '--color-danger': '#ff9e5e',
  '--color-warning': '#f0e442',
  '--color-info': '#9ec5ff',
};

export const displayPrefs = { colorblind: false, reduceFlicker: false };

export const activePalette = (prefs = displayPrefs) =>
  prefs.colorblind ? PALETTES.deuteranopia : PALETTES.standard;
