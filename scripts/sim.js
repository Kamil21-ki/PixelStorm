// Bot symulacyjny: rozgrywa dyżury strategią "najbliższa pasująca jednostka + Zielona Fala zawsze"
// i raportuje odsetek zaliczeń oraz gwiazdki. Użycie:
//   npm run sim -- [--runs 30] [--shift 01-szkolenie|all] [--skill average|novice|expert|all]
//                  [--upgrades id,id] [--csv katalog] [--json plik] [--md plik]
//                  [--set balance.sciezka=wartosc]... [--set-shift sciezka=wartosc]...
// --set / --set-shift nadpisują wartość (JSON) w balance.json / w pliku dyżuru tylko na czas
// symulacji - do szybkich eksperymentów z balansem bez edycji plików.
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadGameData, upgradeEffects } from '../src/sim/nodeData.js';
import { simulateShift, summarizeRuns } from '../src/sim/ShiftSimulation.js';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce(
      (acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1] ?? true]] : acc),
      [],
    ),
);
const runs = Number(args.runs ?? 30);
const multi = (flag) =>
  process.argv.flatMap((a, i, all) => (a === flag && all[i + 1] ? [all[i + 1]] : []));
const overrides = { balance: multi('--set'), shift: multi('--set-shift') };

// Nadpisanie wartości po ścieżce "a.b.c=JSON" (liczby, true/false, tablice, obiekty).
function applyOverride(root, spec) {
  const [path, raw] = [spec.slice(0, spec.indexOf('=')), spec.slice(spec.indexOf('=') + 1)];
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => o?.[k], root);
  if (!target) throw new Error(`--set: brak ścieżki ${path}`);
  target[last] = JSON.parse(raw);
}
const applyAll = (fresh, shiftId) => {
  for (const o of overrides.balance) applyOverride(fresh.data.balance, o.replace(/^balance\./, ''));
  const shift = fresh.shifts.find((s) => s.id === shiftId);
  for (const o of overrides.shift) applyOverride(shift, o);
  return shift;
};
const { data, shifts } = await loadGameData();
const shiftArg = args.shift ?? 'all';
const skillArg = args.skill ?? 'all';
const chosenShifts = shiftArg === 'all' ? shifts : shifts.filter((s) => s.id.startsWith(shiftArg));
const skillNames = skillArg === 'all' ? Object.keys(data.balance.sim.skills) : [skillArg];
if (chosenShifts.length === 0 || skillNames.some((s) => !data.balance.sim.skills[s])) {
  console.error('Nieznany dyżur lub poziom umiejętności.');
  process.exit(2);
}
const upgradeIds = args.upgrades ? String(args.upgrades).split(',') : [];

const pct = (v) => `${(v * 100).toFixed(0)}%`;
const table = [];
const started = Date.now();
for (const shift of chosenShifts) {
  for (const skillName of skillNames) {
    const results = [];
    for (let seed = 1; seed <= runs; seed++) {
      const fresh = await loadGameData(); // świeże dane na przebieg (systemy mogą modyfikować encje)
      const freshShift = applyAll(fresh, shift.id);
      results.push(
        await simulateShift({
          data: fresh.data,
          map: fresh.map,
          shift: freshShift,
          upgrades: upgradeEffects(fresh.data, upgradeIds),
          skill: fresh.data.balance.sim.skills[skillName],
          seed,
        }),
      );
      if (args.csv && seed === 1) {
        mkdirSync(args.csv, { recursive: true });
        writeFileSync(
          `${args.csv}/${shift.id}_${skillName}_incidents.csv`,
          results[0].telemetry.incidents,
        );
        writeFileSync(
          `${args.csv}/${shift.id}_${skillName}_minigames.csv`,
          results[0].telemetry.minigames,
        );
      }
    }
    const s = summarizeRuns(results);
    table.push({ shift: shift.id, skill: skillName, ...s });
    console.log(
      `${shift.id.padEnd(22)} ${skillName.padEnd(8)} zaliczone ${pct(s.winRate).padStart(4)}  ` +
        `gwiazdki 0/1/2/3: ${s.starHistogram.join('/')}  śr. ${s.meanStars.toFixed(2)}  ` +
        `uratowane ${s.meanSaved.toFixed(1)}/${s.meanTotal.toFixed(1)}  ` +
        `reakcja ${s.meanReactionSec?.toFixed(1) ?? '-'} s  punkty ${s.meanScore.toFixed(0)}  minigry ${s.meanMinigameWinRate === null ? '-' : pct(s.meanMinigameWinRate)}`,
    );
  }
}
console.log(
  `\nCzas: ${((Date.now() - started) / 1000).toFixed(1)} s, przebiegów na wiersz: ${runs}`,
);

if (args.json) writeFileSync(args.json, JSON.stringify({ runs, table }, null, 2));
if (args.md) {
  const lines = [
    '| Dyżur | Poziom | Zaliczone | Gwiazdki 0/1/2/3 | Śr. gwiazdki | Uratowane | Śr. reakcja [s] | Minigry wygrane |',
    '| --- | --- | ---: | --- | ---: | ---: | ---: | ---: |',
    ...table.map(
      (r) =>
        `| ${r.shift} | ${r.skill} | ${pct(r.winRate)} | ${r.starHistogram.join('/')} | ${r.meanStars.toFixed(2)} | ` +
        `${r.meanSaved.toFixed(1)} z ${r.meanTotal.toFixed(1)} | ${r.meanReactionSec?.toFixed(1) ?? '-'} | ` +
        `${r.meanMinigameWinRate === null ? '-' : pct(r.meanMinigameWinRate)} |`,
    ),
  ];
  writeFileSync(args.md, `${lines.join('\n')}\n`);
}
