import {
  ACCENT_COLOR,
  FONT_FAMILY,
  MINIGAME_UI,
  TEXT_COLOR,
  VIDEOSCAN_UI,
} from '../core/config.js';
import { createSeededRng } from '../core/seededRng.js';
import { ATLAS_KEY, hasFrame } from '../scenes/city/atlas.js';
import { SCAN_VERDICTS as V } from '../systems/VideoScanLogic.js';
import { VideoScanSession } from '../systems/VideoScanSession.js';
import { MinigameBase } from './MinigameBase.js';

const UI = VIDEOSCAN_UI;
const MUTED = '#8a96b0';
const SERVICE_LABELS = { fire: 'Straż pożarna', ambulance: 'Pogotowie', police: 'Policja' };
const hashString = (s) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);
const toInt = (hex) => Number.parseInt(hex.slice(1), 16);

// Skaner wideo AI: klik w ramkę -> wybór klasy. Logika w VideoScanSession; tu rysowanie i wejście.
export class VideoScanMinigame extends MinigameBase {
  static TYPE = 'videoscan';

  constructor() {
    super(VideoScanMinigame.TYPE, 'Skaner wideo AI');
  }

  onStart(params) {
    const { balance } = this.registry.get('data');
    this.cfg = balance.minigames.types[VideoScanMinigame.TYPE];
    const incident = params.extra.incident;
    const attributes = incident?.hiddenAttributes ?? this.cfg.debugAttributes;
    this.session = new VideoScanSession({
      cfg: this.cfg,
      attributes,
      knownServices: incident?.knownServices ?? this.cfg.debugKnownServices,
      severity: incident?.severity ?? this.cfg.debugSeverity,
      rng: createSeededRng(this.cfg.seed ^ hashString(params.incidentId ?? String(Date.now()))),
      penalties: balance.minigames.penalties,
    });
    this.depthBase = MINIGAME_UI.depth + 1;
    this.gfx = this.add.graphics().setDepth(this.depthBase);
    this.sprites = this.add.container(0, 0).setDepth(this.depthBase + 0.5);
    this.objectIcons = new Map(); // id obiektu -> obraz ikony
    this.carImages = [];
    this.layer = this.add.container(0, 0).setDepth(this.depthBase + 1);
    this.boxes = new Map(); // id obiektu -> { hit, label }
    this.selectedId = null;
    this.buildSidePanel();
    this.refreshSidePanel();
  }

  text(x, y, str, { color = TEXT_COLOR, size = MINIGAME_UI.hintFont, origin = [0, 0], wrap } = {}) {
    const t = this.add
      .text(x, y, str, {
        fontFamily: FONT_FAMILY,
        fontSize: size,
        color,
        wordWrap: wrap ? { width: wrap } : undefined,
      })
      .setOrigin(...origin);
    this.layer.add(t);
    return t;
  }

  button(x, y, label, color, onClick, size = MINIGAME_UI.hintFont) {
    const b = this.add
      .text(x, y, label, {
        fontFamily: FONT_FAMILY,
        fontSize: size,
        color: '#0b0f1a',
        backgroundColor: color,
        padding: { x: 14, y: 8 },
        fixedWidth: UI.side.w - 40,
        align: 'center',
      })
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', onClick);
    this.layer.add(b);
    return b;
  }

  // ---- panel boczny: służby, wybór klasy, zakończenie ----
  buildSidePanel() {
    const { x, y } = UI.side;
    this.text(x, y, 'Wymagane służby', { color: ACCENT_COLOR, size: MINIGAME_UI.titleFont });
    this.servicesText = this.text(x + 4, y + 44, '', { size: '18px', wrap: UI.side.w });
    this.statusText = this.text(x + 4, y + 150, '', { color: MUTED, wrap: UI.side.w });
    this.classButtons = Object.entries(this.cfg.classes).map(([id, c], i) =>
      this.button(x + 4, y + 220 + i * 50, c.name, c.color, () => this.choose(id), '18px'),
    );
    this.button(x + 4, y + 490, 'Zakończ analizę', ACCENT_COLOR, () => this.finishScan(), '18px');
  }

  refreshSidePanel() {
    const s = this.session;
    const known = new Set(s.knownServices);
    const lines = s.recommendedUnits.map(
      (svc) => `${known.has(svc) ? '•' : '+'} ${SERVICE_LABELS[svc] ?? svc}`,
    );
    const estimate = s.revealed.length < s.attributes.length ? ' (szacunek)' : '';
    this.servicesText.setText(`${lines.join('\n')}${estimate ? `\n${estimate}` : ''}`);
    const selected = this.selectedId && !s.results.has(this.selectedId);
    this.classButtons.forEach((b) =>
      b.setVisible(Boolean(selected)).setAlpha(s.isLocked ? 0.4 : 1),
    );
    if (s.isLocked)
      this.statusText.setText(`Weryfikacja fałszywego alarmu… ${Math.ceil(s.lockSec)} s`);
    else if (selected) this.statusText.setText('Wybierz klasyfikację obiektu.');
    else this.statusText.setText('Kliknij ramkę AI na obrazie, aby sklasyfikować obiekt.');
  }

  choose(classId) {
    const res = this.session.classify(this.selectedId, classId);
    if (!res.ok) return;
    this.logInput('classify', { objectId: this.selectedId, classId });
    this.drainPenalties();
    const box = this.boxes.get(this.selectedId);
    const verdictColor = res.verdict === V.CORRECT || res.verdict === V.DISMISSED ? UI.ok : UI.bad;
    box.verdictColor = verdictColor;
    box.label.setText(`${this.cfg.classes[classId].name}${res.revealed ? ' ✔' : ''}`);
    this.selectedId = null;
    this.refreshSidePanel();
  }

  drainPenalties() {
    for (const p of this.session.drainPenalties()) this.control.run.addPenalty(p.id, p.points);
  }

  finishScan() {
    this.logInput('finish');
    this.session.finish();
    this.finishRun();
  }

  finishRun() {
    this.drainPenalties();
    const { score, success, effects } = this.session.evaluate();
    if (success) this.win({ score, effects });
    else this.lose({ score, effects });
  }

  // ---- klatka ----
  onUpdate(delta) {
    const s = this.session;
    s.update(delta / 1000);
    if (s.finished) {
      this.finishRun();
      return;
    }
    for (const o of s.visibleObjects) if (!this.boxes.has(o.id)) this.addBox(o);
    this.refreshSidePanel();
    this.draw();
    this.report(s.evaluate());
  }

  addBox(o) {
    const { x, y, w, h } = UI.view;
    const half = UI.boxHalf;
    const cx = x + o.x * w;
    const cy = y + o.y * h;
    const hit = this.add
      .rectangle(cx, cy, half * 2, half * 2, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => {
        if (!this.session.results.has(o.id)) this.selectedId = o.id;
      });
    const label = this.text(
      cx,
      cy - half - 14,
      `${this.cfg.classes[o.suggested].name}? ${Math.round(o.confidence * 100)}%`,
      { size: '13px', origin: [0.5, 0] },
    );
    this.layer.add(hit);
    this.boxes.set(o.id, { hit, label, verdictColor: null });
  }

  draw() {
    const { x, y, w, h } = UI.view;
    const g = this.gfx;
    g.clear();
    g.fillStyle(UI.side.fill, UI.side.alpha).fillRect(
      UI.side.x - UI.side.pad,
      UI.side.y - UI.side.pad,
      UI.side.w + 2 * UI.side.pad,
      UI.side.h + 2 * UI.side.pad,
    );
    g.fillStyle(UI.ground, 1).fillRect(x, y, w, h);
    // Skrzyżowanie widziane z góry.
    g.fillStyle(UI.road, 1)
      .fillRect(x, y + h * 0.4, w, h * 0.2)
      .fillRect(x + w * 0.4, y, w * 0.2, h);
    g.lineStyle(2, UI.roadMark, 0.6)
      .lineBetween(x, y + h * 0.5, x + w, y + h * 0.5)
      .lineBetween(x + w * 0.5, y, x + w * 0.5, y + h);
    for (const [i, v] of this.session.scene.vehicles.entries()) {
      if (this.drawCarSprite(i, v)) continue;
      const vw = v.horizontal ? UI.vehicle.long : UI.vehicle.short;
      const vh = v.horizontal ? UI.vehicle.short : UI.vehicle.long;
      g.fillStyle(UI.vehicle.colors[i % UI.vehicle.colors.length], 1).fillRect(
        x + v.x * w - vw / 2,
        y + v.y * h - vh / 2,
        vw,
        vh,
      );
    }
    g.lineStyle(3, UI.edge, 1).strokeRect(x, y, w, h);
    this.drawObjects();
    this.drawScanline();
  }

  // Auto na skrzyżowaniu jako sprite (mg.car.N, obrócony dla pionowych); false = rysuj prostokąt.
  drawCarSprite(i, v) {
    const frame = `mg.car.${(i % UI.vehicle.colors.length) + 1}`;
    if (!hasFrame(this, frame)) return false;
    let img = this.carImages[i];
    if (!img) {
      img = this.add
        .image(0, 0, ATLAS_KEY, frame)
        .setDisplaySize(UI.vehicle.long, UI.vehicle.short);
      this.sprites.add(img);
      this.carImages[i] = img;
    }
    const { x, y, w, h } = UI.view;
    img.setPosition(x + v.x * w, y + v.y * h).setAngle(v.horizontal ? 0 : 90);
    return true;
  }

  // Ikona obiektu (mg.obj.<klasa>); null, gdy brak grafiki -> kolorowe kółko.
  objectIcon(o) {
    const frame = `mg.obj.${o.lookalike}`;
    if (!hasFrame(this, frame)) return null;
    let img = this.objectIcons.get(o.id);
    if (!img) {
      img = this.add.image(0, 0, ATLAS_KEY, frame).setDisplaySize(UI.objectIconPx, UI.objectIconPx);
      this.sprites.add(img);
      this.objectIcons.set(o.id, img);
    }
    return img;
  }

  // Obiekt widać jako sobowtór (kolorowy znacznik); ramka AI nakłada się z niepewnością.
  drawObjects() {
    const { x, y, w, h } = UI.view;
    const g = this.gfx;
    const flicker = Math.floor(this.time.now / UI.flickerMs) % 2;
    for (const o of this.session.visibleObjects) {
      const box = this.boxes.get(o.id);
      if (!box) continue;
      const cx = x + o.x * w;
      const cy = y + o.y * h;
      const color = toInt(this.cfg.classes[o.lookalike].color);
      const icon = this.objectIcon(o);
      if (icon) {
        const pulse = flicker && o.lookalike === 'sparks' ? 1.12 : 1;
        icon.setPosition(cx, cy).setScale(pulse * (UI.objectIconPx / icon.frame.realWidth));
      } else {
        g.fillStyle(color, 0.85).fillCircle(
          cx,
          cy,
          UI.objectRadius + (flicker && o.lookalike === 'sparks' ? 3 : 0),
        );
      }
      const selected = o.id === this.selectedId;
      const edge = box.verdictColor ?? (selected ? UI.selected : UI.box);
      g.lineStyle(selected ? 4 : 2, edge, 1).strokeRect(
        cx - UI.boxHalf,
        cy - UI.boxHalf,
        UI.boxHalf * 2,
        UI.boxHalf * 2,
      );
      box.label.setColor(
        box.verdictColor ? `#${box.verdictColor.toString(16).padStart(6, '0')}` : TEXT_COLOR,
      );
    }
  }

  drawScanline() {
    const { x, y, w, h } = UI.view;
    const t = (this.time.now % UI.scanMs) / UI.scanMs;
    this.gfx.lineStyle(2, UI.box, 0.35).lineBetween(x, y + t * h, x + w, y + t * h);
  }
}
