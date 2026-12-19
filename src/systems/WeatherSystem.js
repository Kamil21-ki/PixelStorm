// Pogoda dyżuru (czysta logika, bez Phasera): mgła i ulewa.
// Skracają zasięg kamer i wydłużają drogę hamowania - pojazdy zwalniają
// na zakrętach i skrzyżowaniach mocniej niż na prostej. Mnożniki z balance.weather.
const WEATHER_KINDS = ['rain', 'fog'];

// Kafel drogi z sąsiadami w obu osiach = skrzyżowanie lub zakręt.
export function isCornerTile(map, x, y) {
  if (!map.getRoad(x, y)) return false;
  const horizontal = map.getRoad(x - 1, y) || map.getRoad(x + 1, y);
  const vertical = map.getRoad(x, y - 1) || map.getRoad(x, y + 1);
  return Boolean(horizontal && vertical);
}

export class WeatherSystem {
  // balance: balance.weather { fog|rain: { cameraRangeMultiplier, speedMultiplier, cornerSpeedMultiplier } };
  // map: { getRoad(x, y) }; bus: EventBus (nasłuch weather:changed).
  constructor({ balance, map, bus }) {
    this.balance = balance;
    this.map = map;
    this.bus = bus;
    this.state = { rain: false, fog: false };
    this.cornerCache = new Map();
    this.onChanged = (change) => this.set(change);
    bus.on('weather:changed', this.onChanged);
  }

  destroy() {
    this.bus.off('weather:changed', this.onChanged);
  }

  set(change = {}) {
    for (const kind of WEATHER_KINDS) {
      if (typeof change[kind] === 'boolean') this.state[kind] = change[kind];
    }
  }

  get active() {
    return WEATHER_KINDS.filter((kind) => this.state[kind]);
  }

  product(field) {
    return this.active.reduce((m, kind) => m * this.balance[kind][field], 1);
  }

  // Mnożnik zasięgu wszystkich kamer (1 = bez zmian).
  cameraRangeMultiplier() {
    return this.product('cameraRangeMultiplier');
  }

  isCorner(x, y) {
    const k = `${x},${y}`;
    if (!this.cornerCache.has(k)) this.cornerCache.set(k, isCornerTile(this.map, x, y));
    return this.cornerCache.get(k);
  }

  // Mnożnik prędkości pojazdu na kaflu: ogólny, a na zakręcie / skrzyżowaniu dodatkowo hamowanie.
  speedMultiplier(x, y) {
    if (this.active.length === 0) return 1;
    const base = this.product('speedMultiplier');
    return this.isCorner(x, y) ? base * this.product('cornerSpeedMultiplier') : base;
  }
}
