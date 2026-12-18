// Kalibracja Zielonej Fali: losowe trasy z falą i bez niej, mediana skrócenia
// czasu dojazdu kontra deklaracja z balance.greenWaveTimeReduction.
// Użycie: npm run calibrate:greenwave [-- --routes 200 --seed 7]
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createSeededRng } from '../src/core/seededRng.js';
import { FleetSystem } from '../src/systems/FleetSystem.js';
import { GreenWaveSystem } from '../src/systems/GreenWaveSystem.js';
import { CityMap } from '../src/world/CityMap.js';
import { Pathfinder } from '../src/world/Pathfinder.js';
import { TrafficModel } from '../src/world/TrafficModel.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? Number(argv[i + 1]) : fallback;
};

const balance = read('../data/balance.json');
const specs = read('../data/vehicles.json');
const cal = balance.greenWave.calibration;
const routes = arg('routes', cal.routes);
const seed = arg('seed', cal.seed);
const period = argv.includes('--period') ? argv[argv.indexOf('--period') + 1] : undefined;
const map = CityMap.fromTiled(read('../assets/maps/test-city.tmj'), 'test-city.tmj');
const pathfinder = new Pathfinder(map);
const clock = { delta: (ms) => ms };
const stepMs = cal.stepSec * 1000;

const roadTiles = [];
for (let y = 0; y < map.height; y++) {
  for (let x = 0; x < map.width; x++) if (map.grid.isPassable(x, y)) roadTiles.push({ x, y });
}

// Jedna jazda od bazy do celu; zwraca czas dojazdu (s) albo null (brak trasy).
async function drive({ depot, target, warmupSec, withWave }) {
  const bus = new EventEmitter();
  const traffic = new TrafficModel({
    map,
    trafficBalance: balance.traffic,
    reliefFraction: balance.greenWave.congestionRelief,
    periodId: period ?? balance.traffic.defaultPeriod,
  });
  traffic.update(warmupSec);
  const fleet = new FleetSystem({
    map,
    pathfinder,
    vehicleSpecs: specs,
    dispatchBalance: balance.dispatch,
    bus,
    clock,
    traffic,
  });
  fleet.spawnFromDepots();
  const v = fleet.vehicles.find((x) => x.depotId === depot.id);
  const wave = new GreenWaveSystem({ fleet, balance: balance.greenWave, bus, clock });
  if (!(await fleet.dispatch(v.id, target))) return null;
  let used = 0;
  for (let t = 0; t < cal.maxSimSec; t += cal.stepSec) {
    if (withWave) {
      // Gracz klika kolejne skrzyżowania na trasie, gdy wóz jest blisko.
      for (const c of wave.routeIntersections(v)) {
        if (used >= cal.wavesPerRoute) break;
        if (c.tilesAhead > cal.activationLookaheadTiles) continue;
        if (wave.activate(c.intersectionId).ok) used++;
      }
    }
    fleet.update(stepMs);
    wave.update(stepMs);
    if (v.state !== 'enRoute') return t + cal.stepSec;
  }
  return cal.maxSimSec;
}

const rng = createSeededRng(seed);
const pick = (list) => list[Math.floor(rng() * list.length)];
const results = [];
for (let guard = 0; results.length < routes && guard < routes * 20; guard++) {
  const depot = pick(map.depots);
  const target = pick(roadTiles);
  const warmupSec = rng() * cal.warmupMaxSec;
  const dist = Math.abs(target.x - depot.accessTile.x) + Math.abs(target.y - depot.accessTile.y);
  if (dist < cal.minRouteTiles) continue;
  const job = { depot, target, warmupSec };
  const base = await drive({ ...job, withWave: false });
  const fast = await drive({ ...job, withWave: true });
  if (base === null || fast === null || base <= 0) continue;
  results.push({ base, fast, reduction: (base - fast) / base });
}

const sorted = results.map((r) => r.reduction).sort((a, b) => a - b);
const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const median = (q(0.5) + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
const mean = (key) => results.reduce((s, r) => s + r[key], 0) / results.length;
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const target = balance.greenWaveTimeReduction;
const tol = cal.toleranceReduction;

console.log(`Zielona Fala - kalibracja: ${results.length} tras, ziarno ${seed}`);
console.log(`Pora dyżuru: ${period ?? balance.traffic.defaultPeriod}`);
console.log(
  `Średni czas dojazdu: bez fali ${mean('base').toFixed(1)} s, z falą ${mean('fast').toFixed(1)} s`,
);
console.log(`Skrócenie: P10 ${pct(q(0.1))} | mediana ${pct(median)} | P90 ${pct(q(0.9))}`);
const ok = Math.abs(median - target) <= tol;
console.log(`Cel ${pct(target)} +/- ${pct(tol)}: ${ok ? 'OK' : 'POZA ZAKRESEM'}`);
process.exit(ok ? 0 : 1);
