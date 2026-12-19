// Jedna klasa na minigrę, dziedziczy po MinigameBase.
import { DummyMinigame } from './DummyMinigame.js';
import { FirefightMinigame } from './FirefightMinigame.js';
import { VideoScanMinigame } from './VideoScanMinigame.js';

export { MinigameBase } from './MinigameBase.js';
export { DummyMinigame, FirefightMinigame, VideoScanMinigame };

// Sceny-nakładki rejestrowane w main.js; typ musi istnieć w balance.minigames.types.
export const MINIGAME_SCENES = [DummyMinigame, FirefightMinigame, VideoScanMinigame];
export const MINIGAME_TYPES = MINIGAME_SCENES.map((c) => c.TYPE);
