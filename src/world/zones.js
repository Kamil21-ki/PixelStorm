// Strefy specjalne (przemysłowe, tunele) z data/zones.json: czysta logika, bez Phasera.
// Strefa to prostokąt kafli; tunel ma portale (wjazdy), od których liczymy głębokość.
export const ZONE_KINDS = Object.freeze(['industrial', 'tunnel']);
export const SENSOR_TYPES = Object.freeze(['gas', 'smoke', 'temperature']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isInteger(v);
const isTile = (t) => isObj(t) && isInt(t.x) && isInt(t.y);
const inRect = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

// ctx: { templates, map (CityMap, opcjonalnie) }. -> lista komunikatów (pusta = poprawne).
export function validateZones(data, ctx = {}) {
  const out = [];
  const add = (path, msg) => out.push(`data/zones.json: ${path}: ${msg}`);
  if (!isObj(data?.zones) || Object.keys(data.zones).length === 0)
    return [...out, 'data/zones.json: zones: brak stref'];
  const ids = new Set();
  const checkTile = (path, t) => {
    if (!isTile(t)) return add(path, 'oczekiwano { x, y } (kafle)');
    if (ctx.map && (t.x < 0 || t.y < 0 || t.x >= ctx.map.width || t.y >= ctx.map.height))
      add(path, 'kafel poza mapą');
  };
  for (const [zid, z] of Object.entries(data.zones)) {
    const p = `zones.${zid}`;
    if (!ZONE_KINDS.includes(z.kind)) add(`${p}.kind`, `dozwolone: ${ZONE_KINDS.join(', ')}`);
    if (typeof z.name !== 'string' || !z.name) add(`${p}.name`, 'oczekiwano tekstu');
    const r = z.rect;
    if (!(isObj(r) && [r.x, r.y, r.w, r.h].every(isInt) && r.w > 0 && r.h > 0))
      add(`${p}.rect`, 'oczekiwano { x, y, w, h } (liczby całkowite, w i h > 0)');
    if (!(isInt(z.occupants) && z.occupants >= 0)) add(`${p}.occupants`, 'liczba całkowita >= 0');
    if (z.kind === 'tunnel') {
      if (!Array.isArray(z.portals) || z.portals.length === 0)
        add(`${p}.portals`, 'tunel wymaga niepustej listy portali');
      else z.portals.forEach((t, i) => checkTile(`${p}.portals[${i}]`, t));
      for (const [i, rl] of (z.relays ?? []).entries()) {
        const rp = `${p}.relays[${i}]`;
        if (typeof rl.id !== 'string' || !rl.id) add(`${rp}.id`, 'oczekiwano tekstu');
        else if (ids.has(rl.id)) add(`${rp}.id`, `powtórzony identyfikator "${rl.id}"`);
        ids.add(rl.id);
        checkTile(`${rp}.tile`, rl.tile);
        if (isTile(rl.tile) && isObj(r) && !inRect(r, rl.tile.x, rl.tile.y))
          add(`${rp}.tile`, 'przekaźnik musi stać w tunelu');
      }
    } else if (z.relays !== undefined) add(`${p}.relays`, 'przekaźniki tylko w tunelach');
    for (const [i, s] of (z.sensors ?? []).entries()) {
      const sp = `${p}.sensors[${i}]`;
      if (typeof s.id !== 'string' || !s.id) add(`${sp}.id`, 'oczekiwano tekstu');
      else if (ids.has(s.id)) add(`${sp}.id`, `powtórzony identyfikator "${s.id}"`);
      ids.add(s.id);
      if (!SENSOR_TYPES.includes(s.type))
        add(`${sp}.type`, `dozwolone: ${SENSOR_TYPES.join(', ')}`);
      checkTile(`${sp}.tile`, s.tile);
      if (isTile(s.tile) && isObj(r) && !inRect(r, s.tile.x, s.tile.y))
        add(`${sp}.tile`, 'czujnik musi leżeć w strefie');
      for (const k of ['alertTemplateId', 'redTemplateId']) {
        if (ctx.templates && !ctx.templates[s[k]]) add(`${sp}.${k}`, `nieznany szablon "${s[k]}"`);
      }
    }
  }
  return out;
}

export class ZoneMap {
  constructor(data) {
    this.zones = Object.entries(data.zones).map(([id, z]) => ({ id, ...z }));
    this.sensors = this.zones.flatMap((z) =>
      (z.sensors ?? []).map((s) => ({ ...s, zoneId: z.id, zoneName: z.name })),
    );
    this.relays = this.zones.flatMap((z) =>
      (z.relays ?? []).map((r) => ({ ...r, zoneId: z.id, zoneName: z.name })),
    );
  }

  zone(id) {
    return this.zones.find((z) => z.id === id) ?? null;
  }

  zoneAt(x, y) {
    return this.zones.find((z) => inRect(z.rect, x, y)) ?? null;
  }

  sensor(id) {
    return this.sensors.find((s) => s.id === id) ?? null;
  }

  relay(id) {
    return this.relays.find((r) => r.id === id) ?? null;
  }

  // Głębokość w tunelu (0 = tuż przy portalu); -1 poza tunelem.
  tunnelDepth(x, y) {
    const z = this.zoneAt(x, y);
    if (z?.kind !== 'tunnel') return -1;
    const dist = Math.min(...z.portals.map((p) => Math.abs(p.x - x) + Math.abs(p.y - y)));
    return Math.max(0, dist - 1);
  }
}
