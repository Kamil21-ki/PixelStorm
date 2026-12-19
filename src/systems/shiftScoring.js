// Ocena dyżuru: statystyki -> gwiazdki (czysta logika).

export function summarize(reactionsSec, outcomes) {
  const saved = outcomes.filter((o) => o === 'success').length;
  return {
    total: outcomes.length,
    saved,
    lost: outcomes.length - saved,
    avgReactionSec: reactionsSec.length
      ? reactionsSec.reduce((a, b) => a + b, 0) / reactionsSec.length
      : null,
  };
}

// Najwyższy spełniony próg (0-3). Wszystkie warunki progu muszą być spełnione.
export function computeStars(stats, starsCfg) {
  let result = 0;
  for (const tier of [1, 2, 3]) {
    const c = starsCfg[tier];
    const ok =
      stats.avgReactionSec !== null &&
      stats.avgReactionSec <= c.maxAvgReactionSec &&
      stats.saved >= c.minSaved &&
      stats.lost <= c.maxLost;
    if (!ok) break;
    result = tier;
  }
  return result;
}
