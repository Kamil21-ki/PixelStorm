import { keyLabel, matchesBinding } from '../core/keybindings.js';

// Skróty scen Phasera z ustawień gracza (rejestr: `settings`). Nasłuch znika razem ze sceną.
export function onBinding(scene, action, handler, { once = false } = {}) {
  const settings = scene.registry.get('settings');
  const keyboard = scene.input.keyboard;
  const listener = (e) => {
    if (e.repeat || !matchesBinding(e, settings.binding(action))) return;
    if (once) keyboard.off('keydown', listener);
    handler(e);
  };
  keyboard.on('keydown', listener);
}

export const bindingLabel = (scene, action) =>
  keyLabel(scene.registry.get('settings').binding(action));
