import { describe, expect, it } from 'vitest';
import { loadGameData, upgradeEffects } from '../src/sim/nodeData.js';
import { simulateShift, summarizeRuns } from '../src/sim/ShiftSimulation.js';

async function play(shiftPrefix, skillName, seed) {
  const { data, map, shifts } = await loadGameData();
  return simulateShift({
    data,
    map,
    shift: shifts.find((s) => s.id.startsWith(shiftPrefix)),
    upgrades: upgradeEffects(data),
    skill: data.balance.sim.skills[skillName],
    seed,
  });
}

describe('bot symulacyjny', () => {
  it('rozgrywa dyżur do końca i zwraca telemetrię', async () => {
    const run = await play('01', 'expert', 1);
    expect([0, 1, 2, 3]).toContain(run.stars);
    expect(run.stats.total).toBeGreaterThan(0);
    expect(run.telemetry.incidents.split('\r\n')[0]).toContain('reactionSec');
    expect(run.unitsSent).toBeGreaterThan(0);
  });

  it('jest deterministyczny dla tego samego ziarna', async () => {
    const a = await play('02', 'average', 3);
    const b = await play('02', 'average', 3);
    expect(b.stars).toBe(a.stars);
    expect(b.stats).toEqual(a.stats);
  });

  it('summarizeRuns liczy odsetek zaliczeń', () => {
    const run = (stars) => ({
      stars,
      score: 50,
      stats: { saved: 1, lost: 0, total: 1, avgReactionSec: 10 },
      minigames: [],
    });
    const s = summarizeRuns([run(0), run(2), run(3), run(1)]);
    expect(s.winRate).toBe(0.75);
    expect(s.starHistogram).toEqual([1, 1, 1, 1]);
  });
});
