import { ACCENT_COLOR, FONT_FAMILY, GAME_HEIGHT, GAME_WIDTH, TEXT_COLOR } from '../core/config.js';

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

// Przyciski w prawym górnym rogu ekranu wyniku: obejrzyj i zapisz powtórkę dyżuru.
export function addReplayButtons(scene, { onWatch, onSave }) {
  const width = 190;
  [
    { label: 'Obejrzyj powtórkę', onClick: onWatch },
    { label: 'Zapisz powtórkę', onClick: onSave },
  ].forEach((b, i) =>
    addButton(scene, {
      ...b,
      x: GAME_WIDTH - width / 2 - 16,
      y: 30 + i * 42,
      width,
      height: 36,
      size: 16,
    }),
  );
}

const MODAL_DEPTH = 100;
const MODAL_DIM = 0.75;
const MODAL_WIDTH = 640;
const MODAL_HEIGHT = 260;

// Okno potwierdzenia nad sceną (zasłania resztę i blokuje kliknięcia pod spodem).
// Domyślnie zaznaczone jest "Anuluj"; ←/→ zmieniają wybór, Enter zatwierdza, Esc anuluje.
// Scena ma sprawdzać `scene.modal` we własnych skrótach. -> { close }.
export function addConfirm(
  scene,
  { title, text, yesLabel = 'Tak', noLabel = 'Anuluj', onYes, onNo = () => {} },
) {
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;
  const objects = [];
  const track = (...list) => {
    for (const o of list) objects.push(o.setDepth(MODAL_DEPTH));
  };
  const blocker = scene.add
    .rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, 0x000000, MODAL_DIM)
    .setInteractive();
  const panel = scene.add
    .rectangle(cx, cy, MODAL_WIDTH, MODAL_HEIGHT, PANEL_COLOR)
    .setStrokeStyle(2, ACCENT_HEX);
  track(blocker, panel);
  track(addText(scene, cx, cy - 90, title, 26, ACCENT_COLOR).setOrigin(0.5));
  track(
    addText(scene, cx, cy - 20, text, 19, TEXT_COLOR, {
      wordWrap: { width: MODAL_WIDTH - 60 },
      align: 'center',
    }).setOrigin(0.5),
  );

  let focus = 1; // 0 = tak, 1 = anuluj
  const buttons = [
    { x: cx - 150, label: yesLabel },
    { x: cx + 150, label: noLabel },
  ].map(({ x, label }, i) => {
    const b = addButton(scene, {
      x,
      y: cy + 85,
      width: 240,
      height: 50,
      label,
      onClick: () => choose(i),
    });
    track(b.bg, b.text);
    return b;
  });
  const paint = () =>
    buttons.forEach((b, i) =>
      b.bg.setStrokeStyle(i === focus ? 4 : 2, i === focus ? ACCENT_HEX : BORDER_COLOR),
    );
  paint();

  const keyboard = scene.input.keyboard;
  const onKey = (e) => {
    if (e.repeat) return;
    if (e.code === 'Escape') choose(1);
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') choose(focus);
    else if (['ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) {
      focus = 1 - focus;
      paint();
    }
  };
  keyboard.on('keydown', onKey);
  scene.modal = true;

  function close() {
    keyboard.off('keydown', onKey);
    for (const o of objects) o.destroy();
    // Enter z okna nie może od razu uruchomić skrótu sceny pod spodem.
    scene.time.delayedCall(0, () => {
      scene.modal = false;
    });
  }
  function choose(i) {
    close();
    (i === 0 ? onYes : onNo)();
  }
  return { close };
}
