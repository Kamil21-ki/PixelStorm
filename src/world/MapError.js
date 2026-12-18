// Błąd mapy z czytelnym wskazaniem miejsca: plik, warstwa, kafel/obiekt, pole.
export class MapError extends Error {
  constructor(file, { layer, where, field } = {}, detail) {
    const parts = [`Mapa "${file}"`];
    if (layer) parts.push(`warstwa "${layer}"`);
    if (where) parts.push(where);
    if (field) parts.push(`pole "${field}"`);
    super(`${parts.join(', ')}: ${detail}`);
    this.name = 'MapError';
    this.file = file;
    this.layer = layer ?? null;
    this.field = field ?? null;
  }
}
