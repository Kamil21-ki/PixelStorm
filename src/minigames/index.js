// Jedna klasa na minigrę, dziedziczy po MinigameBase.
import { DummyMinigame } from './DummyMinigame.js';

export { MinigameBase } from './MinigameBase.js';
export { DummyMinigame };

// Sceny-nakładki rejestrowane w main.js; typ musi istnieć w balance.minigames.types.
export const MINIGAME_SCENES = [DummyMinigame];
export const MINIGAME_TYPES = MINIGAME_SCENES.map((c) => c.TYPE);
