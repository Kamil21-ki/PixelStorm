import { dateKey, seedFromText } from '../core/dailySeed.js';

export const CHALLENGE_MODES = Object.freeze({ ENDLESS: 'endless', DAILY: 'daily' });
export const CHALLENGE_NAMES = Object.freeze({
  endless: 'Tryb bez końca',
  daily: 'Wyzwanie dnia',
});

// "Dyżur" dla trybu bez końca / wyzwania dnia. cfg: balance.endless.
// Wyzwanie dnia: ziarno tylko z daty. Tryb bez końca: z chwili startu.
export function challengeShift({ type, cfg, districtIds, now = new Date() }) {
  const date = dateKey(now);
  const daily = type === CHALLENGE_MODES.DAILY;
  return {
    id: daily ? `daily-${date}` : 'endless',
    order: 0,
    name: daily ? `${CHALLENGE_NAMES.daily} ${date}` : CHALLENGE_NAMES.endless,
    mode: { type, date },
    seed: seedFromText(daily ? date : `endless:${now.getTime()}`),
    districts: districtIds,
    durationSec: Infinity,
    start: cfg.start,
    events: [],
  };
}
