import manifest from '../../assets/manifest.json';

// Mapy Tiled spakowane przez Vite jako tekst (działa też w Electronie z file://).
const mapModules = import.meta.glob('../../assets/maps/*.tmj', {
  query: '?raw',
  import: 'default',
});

// Klucz mapy z manifestu -> { file, load: () => Promise<obiekt JSON> }.
export function getMapSource(key) {
  const path = manifest.maps?.[key];
  if (!path) throw new Error(`Manifest: brak mapy "${key}" w assets/manifest.json (sekcja "maps")`);
  const loader = mapModules[`../../assets/${path}`];
  if (!loader) throw new Error(`Manifest: mapa "${key}" wskazuje brakujący plik "${path}"`);
  return { file: path.split('/').pop(), load: async () => JSON.parse(await loader()) };
}

// Obrazy i atlasy (png/json) jako adresy URL spakowane przez Vite.
const urlModules = import.meta.glob('../../assets/sprites/**/*.{png,json}', {
  query: '?url',
  import: 'default',
  eager: true,
});

// Ścieżka względem assets/ (jak w manifeście) -> adres pliku albo null, gdy pliku brak
// (wtedy Assets generuje placeholder).
export function getAssetUrl(path) {
  return (path && urlModules[`../../assets/${path}`]) || null;
}

export { manifest as rawManifest };

// Pliki audio (ogg/mp3/wav) jako adresy URL; brak pliku -> null (AudioManager syntezuje dźwięk).
const audioModules = import.meta.glob('../../assets/audio/**/*.{ogg,mp3,wav}', {
  query: '?url',
  import: 'default',
  eager: true,
});

export function getAudioUrl(path) {
  return (path && audioModules[`../../assets/${path}`]) || null;
}
