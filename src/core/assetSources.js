import manifest from '../../assets/manifest.json';

// Mapy Tiled spakowane przez Vite jako tekst (działa też w Electronie z file://).
const mapModules = import.meta.glob('../../assets/maps/*.tmj', {
  query: '?raw',
  import: 'default',
});

// Klucz z manifestu -> { file, load: () => Promise<obiekt JSON> }.
export function getMapSource(key) {
  const path = manifest[key];
  if (!path) throw new Error(`Manifest: brak klucza "${key}" w assets/manifest.json`);
  const loader = mapModules[`../../assets/${path}`];
  if (!loader) throw new Error(`Manifest: klucz "${key}" wskazuje brakujący plik "${path}"`);
  return { file: path.split('/').pop(), load: async () => JSON.parse(await loader()) };
}

// Obrazy i atlasy (png/json) jako adresy URL spakowane przez Vite.
const urlModules = import.meta.glob('../../assets/sprites/*.{png,json}', {
  query: '?url',
  import: 'default',
  eager: true,
});

// Klucz z manifestu -> adres pliku graficznego albo null, gdy brak (wtedy placeholdery).
export function getAssetUrl(key) {
  const path = manifest[key];
  return (path && urlModules[`../../assets/${path}`]) || null;
}
