// Jedna klasa na minigrę, dziedziczy po MinigameBase.
import { DummyMinigame } from './DummyMinigame.js';
import { FirefightMinigame } from './FirefightMinigame.js';

export { MinigameBase } from './MinigameBase.js';
export { DummyMinigame, FirefightMinigame };

// Sceny-nakładki rejestrowane w main.js; typ musi istnieć w balance.minigames.types.
export const MINIGAME_SCENES = [DummyMinigame, FirefightMinigame];
export const MINIGAME_TYPES = MINIGAME_SCENES.map((c) => c.TYPE);
