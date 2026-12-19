import { ACCENT_COLOR, FONT_FAMILY, TEXT_COLOR } from '../core/config.js';

const MUTED_COLOR = '#8a96b0';
const PANEL_COLOR = 0x121a2b;
const PANEL_HOVER_COLOR = 0x1a2438;
const BORDER_COLOR = 0x2b3853;
const ACCENT_HEX = 0x3ddc97;

export const MENU_COLORS = { muted: MUTED_COLOR, accent: ACCENT_COLOR, text: TEXT_COLOR };

export function addText(scene, x, y, text, size, color = TEXT_COLOR, extra = {}) {
  return scene.add.text(x, y, text, {
    fontFamily: FONT_FAMILY,
    fontSize: `${size}px`,
    color,
    ...extra,
  });
}

export const starString = (n, max = 3) => '★'.repeat(n) + '☆'.repeat(max - n);

// Prostokątny przycisk; enabled=false -> wyszarzony i nieklikalny.
export function addButton(
  scene,
  { x, y, width, height, label, size = 20, enabled = true, onClick },
) {
  const bg = scene.add
    .rectangle(x, y, width, height, PANEL_COLOR)
    .setStrokeStyle(2, enabled ? ACCENT_HEX : BORDER_COLOR);
  const text = addText(scene, x, y, label, size, enabled ? TEXT_COLOR : MUTED_COLOR).setOrigin(0.5);
  if (enabled) {
    bg.setInteractive({ useHandCursor: true })
      .on('pointerover', () => bg.setFillStyle(PANEL_HOVER_COLOR))
      .on('pointerout', () => bg.setFillStyle(PANEL_COLOR))
      .on('pointerup', onClick);
  }
  return { bg, text };
}
