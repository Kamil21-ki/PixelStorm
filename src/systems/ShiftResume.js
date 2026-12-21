import { GameClock } from '../core/GameClock.js';
import { applyShiftState } from './ShiftSnapshot.js';
import { createShiftWorld } from './ShiftWorld.js';

const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// Wyposażenie centrum z kampanii (to samo, które trafia do migawki).
export const campaignLoadout = (campaign) => ({
  upgrades: [...campaign.state.upgrades],
  cameras: [...campaign.state.cameras],
});

// Sprawdza zapis przed wejściem do dyżuru: czy pasuje do kampanii i czy da się go odtworzyć
// w świecie bez grafiki. -> komunikat błędu albo null.
// createBus: () => nowa szyna zdarzeń (osobna od szyny gry).
export function checkResume({ state, shift, data, map, campaign, createBus }) {
  if (state.shiftId !== shift.id) return `zapis dotyczy innego dyżuru (${state.shiftId})`;
  const loadout = campaignLoadout(campaign);
  if (
    !sameSet(state.loadout?.upgrades ?? [], loadout.upgrades) ||
    !sameSet(state.loadout?.cameras ?? [], loadout.cameras)
  ) {
    return 'zapis pochodzi z kampanii z innym wyposażeniem centrum';
  }
  const bus = createBus();
  const world = createShiftWorld({
    data,
    map,
    shift,
    upgrades: campaign.effects(),
    cameraSlots: campaign.cameraSlots,
    bus,
    clock: new GameClock({ bus }),
    launcher: { open: () => {}, close: () => {} },
  });
  try {
    applyShiftState(world, state);
    return null;
  } catch (err) {
    return err.message;
  } finally {
    world.destroy();
  }
}
