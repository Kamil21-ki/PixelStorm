import { EventEmitter } from 'node:events';
import { GameClock } from '../core/GameClock.js';
import { createSeededRng } from '../core/seededRng.js';
import { createShiftWorld } from '../systems/ShiftWorld.js';
import { DispatchBot } from './DispatchBot.js';
import { MinigameBot } from './MinigameBot.js';

// Jeden dyżur rozegrany przez bota na prawdziwych systemach gry (ShiftWorld), bez grafiki.
// Czas gry biegnie krokiem balance.sim.stepMs; decyzje bota co balance.sim.botEveryMs.
// -> { stars, stats, score, elapsedSec, report, telemetry, minigames }
export async function simulateShift({ data, map, shift, upgrades, skill, seed = 1 }) {
  const { balance } = data;
  const bus = new EventEmitter();
  bus.setMaxListeners(0);
  const clock = new GameClock({ bus });
  let pending = null; // minigra otwarta przez MinigameManager
  const launcher = {
    open: (type, params) => {
      pending = { type, params };
    },
    close: () => {},
  };
  // Seed dyżuru przesuwamy o numer przebiegu: losowe pule i pożary różnią się między przebiegami.
  const runShift = { ...shift, seed: shift.seed + seed * balance.sim.seedStride };
  const world = createShiftWorld({ data, map, shift: runShift, upgrades, bus, clock, launcher });
  const botRng = createSeededRng(runShift.seed ^ balance.sim.botSeedXor);
  const dispatchBot = new DispatchBot(
    world,
    skill,
    createSeededRng(runShift.seed ^ balance.sim.botSeedXor ^ 1),
  );
  const minigameBot = new MinigameBot({ balance, skill, rng: botRng });

  let result = null;
  let telemetry = null;
  bus.on('shift:ended', (r) => (result = r));
  bus.on('telemetry:ready', (t) => (telemetry = t.csv));
  world.start();

  const { stepMs, botEveryMs } = balance.sim;
  const limitSec = shift.durationSec + balance.shifts.overtimeGraceSec + balance.sim.extraSec;
  let sinceBotMs = botEveryMs;
  let guardMs = 0;
  const minigames = [];

  while (!result && guardMs / 1000 < limitSec * balance.sim.maxRealFactor) {
    if (pending) {
      minigames.push(await playMinigame(world, pending, minigameBot, stepMs));
      pending = null;
      guardMs += minigames.at(-1).durationSec * 1000;
      continue;
    }
    if (sinceBotMs >= botEveryMs) {
      await dispatchBot.tick();
      sinceBotMs = 0;
    }
    world.update(stepMs);
    sinceBotMs += stepMs;
    guardMs += stepMs;
  }
  if (!result) world.shiftRunner.finish(); // zabezpieczenie: dyżur nie zakończył się w limicie
  world.destroy();
  return {
    shiftId: shift.id,
    stars: result.stars,
    stats: result.stats,
    score: result.report?.score ?? null,
    elapsedSec: result.elapsedSec,
    report: result.report,
    telemetry,
    minigames,
    unitsSent: dispatchBot.sent,
  };
}

// Minigra w czasie rzeczywistym: bot gra (headless), świat idzie w slow-motion do jej końca.
async function playMinigame(world, { type, params }, bot, stepMs) {
  const play = bot.play(params);
  const { control } = params;
  if (!play.final)
    control.run.setPartial({ score: play.result.score, effects: play.result.effects });
  for (const p of play.penalties) control.run.addPenalty(p.id, p.points);
  let t = 0;
  let outcome = null;
  while (world.minigames.isActive && !outcome) {
    world.update(stepMs); // slow-motion: zegar gry skaluje delta
    t += stepMs / 1000;
    if (play.final && t >= play.durationSec) {
      const { success, score, effects } = play.result;
      outcome = control.complete({ success, score, effects });
    } else {
      outcome = control.tick(stepMs); // timeout minigry
    }
  }
  return { type, durationSec: t, success: Boolean(outcome?.success), score: outcome?.score ?? 0 };
}

// Podsumowanie wielu przebiegów jednego dyżuru.
export function summarizeRuns(runs) {
  const n = runs.length;
  const mean = (f) => runs.reduce((s, r) => s + (f(r) ?? 0), 0) / n;
  const hist = [0, 0, 0, 0];
  for (const r of runs) hist[r.stars]++;
  const withReaction = runs.filter((r) => r.stats.avgReactionSec !== null);
  return {
    runs: n,
    winRate: runs.filter((r) => r.stars >= 1).length / n,
    starHistogram: hist,
    meanStars: mean((r) => r.stars),
    meanScore: mean((r) => r.score),
    meanSaved: mean((r) => r.stats.saved),
    meanLost: mean((r) => r.stats.lost),
    meanTotal: mean((r) => r.stats.total),
    meanReactionSec: withReaction.length
      ? withReaction.reduce((s, r) => s + r.stats.avgReactionSec, 0) / withReaction.length
      : null,
    meanMinigameWinRate:
      runs.flatMap((r) => r.minigames).length > 0
        ? runs.flatMap((r) => r.minigames).filter((m) => m.success).length /
          runs.flatMap((r) => r.minigames).length
        : null,
  };
}
