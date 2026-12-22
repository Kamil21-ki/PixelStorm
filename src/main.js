import Phaser from 'phaser';
import { BACKGROUND_COLOR, GAME_HEIGHT, GAME_WIDTH } from './core/config.js';
import { BootScene } from './scenes/BootScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { BriefingScene } from './scenes/BriefingScene.js';
import { CityScene } from './scenes/CityScene.js';
import { DebriefScene } from './scenes/DebriefScene.js';
import { UpgradesScene } from './scenes/UpgradesScene.js';
import { ShiftSelectScene } from './scenes/ShiftSelectScene.js';
import { ChallengeResultScene } from './scenes/ChallengeResultScene.js';
import { CreditsScene } from './scenes/CreditsScene.js';
import { MINIGAME_SCENES } from './minigames/index.js';
import { installCrashGuard } from './core/CrashGuard.js';
import { isDebugEnabled } from './core/debugFlag.js';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'canvas-host',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: BACKGROUND_COLOR,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [
    BootScene,
    MenuScene,
    BriefingScene,
    CityScene,
    DebriefScene,
    UpgradesScene,
    ShiftSelectScene,
    CreditsScene,
    ChallengeResultScene,
    ...MINIGAME_SCENES,
  ],
});

installCrashGuard({ game });
// Uchwyt dla testów E2E i narzędzi balansu (tylko z flagą debug).
if (isDebugEnabled()) window.__game = game;
