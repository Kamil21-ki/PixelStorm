import { CAMERA_PREVIEW } from '../../core/config.js';

// Podglądy na żywo (panel HTML w prawej kolumnie wskazuje prostokąt): dodatkowa kamera Phasera wycentrowana na obszarze kamery AI
// (połowa zasięgu wzdłuż kierunku patrzenia). Najwyżej maxPreviews naraz;
// otwarcie kolejnego zamyka najstarszy.
export class CameraPreviews {
  constructor({ scene, panel, tileSize, ignored = [], onChange = () => {} }) {
    this.scene = scene;
    this.max = panel.size;
    this.ts = tileSize;
    this.ignored = ignored; // obiekty niewidoczne w podglądzie (stożki)
    this.onChange = onChange;
    this.open = new Map(); // id -> { camera, view, index, version }
    this.panel = panel;
    this.panel.onLayout = () => this.relayout();
  }

  isOpen(id) {
    return this.open.has(id);
  }

  toggle(camera) {
    if (this.isOpen(camera.id)) this.close(camera.id);
    else this.show(camera);
  }

  show(camera) {
    if (!camera.powered) return; // kamera bez zasilania nie nadaje obrazu
    if (this.open.size >= this.max) this.close(this.open.keys().next().value);
    const used = new Set([...this.open.values()].map((p) => p.index));
    let index = 0;
    while (used.has(index)) index++;

    const r = this.panel.slotRect(index);
    const view = this.scene.cameras.add(r.x, r.y, r.width, r.height);
    view.setBackgroundColor(CAMERA_PREVIEW.backgroundColor);
    view.ignore(this.ignored);
    this.open.set(camera.id, { camera, view, index, version: -1 });
    this.frame(camera.id);
    this.panel.open(camera.id, camera.label, index, () => this.close(camera.id));
    this.onChange(camera.id, true);
  }

  close(id) {
    const preview = this.open.get(id);
    if (!preview) return;
    this.scene.cameras.remove(preview.view);
    this.panel.close(id);
    this.open.delete(id);
    this.onChange(id, false);
  }

  // Środek obszaru kamery i zoom dopasowany do jej zasięgu.
  frame(id) {
    const p = this.open.get(id);
    const { camera, view } = p;
    const dir = (camera.directionDeg * Math.PI) / 180;
    const half = camera.range / 2;
    const cx = (camera.position.x + 0.5 + Math.cos(dir) * half) * this.ts;
    const cy = (camera.position.y + 0.5 + Math.sin(dir) * half) * this.ts;
    const side = (camera.range * CAMERA_PREVIEW.fillRatio + 1) * this.ts;
    view.setZoom(Math.min(view.width, view.height) / side);
    view.centerOn(cx, cy);
    p.version = camera.version;
  }

  // Zmiana rozmiaru okna: widoki podążają za miejscami w kolumnie.
  relayout() {
    for (const [id, p] of this.open) {
      const r = this.panel.slotRect(p.index);
      p.view.setViewport(r.x, r.y, r.width, r.height);
      this.frame(id);
    }
  }

  // Parametry kamery mogły się zmienić (ulepszenie) - przelicz kadr.
  update() {
    for (const [id, p] of this.open) {
      if (!p.camera.powered) this.close(id);
      else if (p.version !== p.camera.version) this.frame(id);
    }
  }

  destroy() {
    this.panel.onLayout = () => {};
    this.open.clear();
  }
}
