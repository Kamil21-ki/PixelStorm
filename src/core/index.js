import { DataLoader } from './DataLoader.js';
import { GameClock } from './GameClock.js';
import { eventBus } from './EventBus.js';
import { dataSources } from './dataSources.js';

export const gameClock = new GameClock({ bus: eventBus });
export const dataLoader = new DataLoader(dataSources);
export { eventBus };
