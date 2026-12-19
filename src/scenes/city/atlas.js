// Atlas grafik gry (assets/sprites/nexus.png). Gdy go brakuje, renderery
// rysują zastępcze kształty (zasada 4 z CLAUDE.md).
export const ATLAS_KEY = 'nexus';

export const hasAtlas = (scene) => scene.textures.exists(ATLAS_KEY);

export const hasFrame = (scene, frame) =>
  hasAtlas(scene) && scene.textures.get(ATLAS_KEY).has(frame);

// Deterministyczny hash kafla: ta sama mapa zawsze wygląda tak samo.
export const tileHash = (x, y) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;

// Maski sąsiadów: N=1, E=2, S=4, W=8 (zgodne z generatorem grafik).
export const NEIGHBORS = [
  [0, -1, 1],
  [1, 0, 2],
  [0, 1, 4],
  [-1, 0, 8],
];
