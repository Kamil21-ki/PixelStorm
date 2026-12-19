// Dyżury z data/shifts/*.json spakowane przez Vite: nowy dyżur = nowy plik, bez zmian w kodzie.
const modules = import.meta.glob('../../data/shifts/*.json', { import: 'default', eager: true });

// -> { [id]: obiekt dyżuru } posortowane wg `order`.
export function loadShifts() {
  const byName = Object.fromEntries(
    Object.entries(modules).map(([path, shift]) => [
      path.split('/').pop().replace('.json', ''),
      shift,
    ]),
  );
  return Object.values(byName).sort((a, b) => a.order - b.order);
}
