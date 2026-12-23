import { ACCENT_COLOR, FONT_FAMILY, MINIGAME_UI, RESCUE_UI, TEXT_COLOR } from '../core/config.js';
import { createSeededRng } from '../core/seededRng.js';
import { ATLAS_KEY, hasFrame } from '../scenes/city/atlas.js';
import { RESCUE_PHASES as P, buildScenario } from '../systems/RescueLogic.js';
import { RescueSession } from '../systems/RescueSession.js';
import { MinigameBase } from './MinigameBase.js';

const UI = RESCUE_UI;
const MUTED = '#8a96b0';
const PHASE_TITLES = {
  [P.RECON]: 'Krok 1: Rozpoznanie',
  [P.SAFETY]: 'Krok 2: Zabezpieczenie',
  [P.CUT]: 'Krok 3: Cięcie nożycami',
};
const STATE_LABELS = {
  stable: 'stabilny',
  serious: 'ciężki',
  critical: 'krytyczny',
  dead: 'zmarł',
};
const hashString = (s) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);

// Ratownictwo techniczne (wypadek drogowy): rozpoznanie, zabezpieczenie, cięcie.
// Logika w RescueSession; tu rysowanie wraku z góry i przekazywanie kliknięć.
export class RescueMinigame extends MinigameBase {
  static TYPE = 'rescue';

  constructor() {
    super(RescueMinigame.TYPE, 'Ratownictwo techniczne');
  }

  onStart(params) {
    const { balance } = this.registry.get('data');
    this.cfg = balance.minigames.types[RescueMinigame.TYPE];
    const incident = params.extra.incident;
    const scenario = buildScenario({
      cfg: this.cfg,
      template: params.extra.template,
      severity: incident?.severity ?? this.cfg.debugSeverity,
      rng: createSeededRng(this.cfg.seed ^ hashString(params.incidentId ?? String(Date.now()))),
    });
    this.session = new RescueSession({
      cfg: this.cfg,
      scenario,
      penalties: balance.minigames.penalties,
    });
    this.vehicle = scenario.vehicle;
    this.bodyH = UI.bodyWidthPx;
    this.bodyW = this.bodyH * this.vehicle.length;
    this.depthBase = MINIGAME_UI.depth + 1;
    // Tło i nadwozie (bg) -> sprite wraku -> oznaczenia i koła (gfx).
    this.bg = this.add.graphics().setDepth(this.depthBase);
    this.gfx = this.add.graphics().setDepth(this.depthBase + 0.5);
    this.wreck = this.createWreckSprite();
    this.layer = this.add.container(0, 0).setDepth(this.depthBase + 1);
    this.groups = { [P.RECON]: [], [P.SAFETY]: [], [P.CUT]: [] };
    this.shownPhase = null;
    this.buildSidePanel();
    this.buildInput();
    this.refreshSidePanel();
  }

  // Sprite wraku z góry (mg.vehicle.<typ>); gdy go brak, nadwozie rysuje Graphics.
  createWreckSprite() {
    const frame = `mg.vehicle.${this.session.scenario.typeId}`;
    if (!hasFrame(this, frame)) return null;
    const tl = this.toScreen({ x: 0, y: 0 });
    return this.add
      .image(tl.x, tl.y, ATLAS_KEY, frame)
      .setOrigin(0, 0)
      .setDisplaySize(this.bodyW, this.bodyH)
      .setDepth(this.depthBase + 0.25);
  }

  // ---- układ współrzędnych nadwozia ----
  toScreen({ x, y }) {
    const { view } = UI;
    return {
      x: view.x + view.w / 2 + (x - 0.5) * this.bodyW,
      y: view.y + view.h / 2 + (y - 0.5) * this.bodyH,
    };
  }

  toBody(sx, sy) {
    const { view } = UI;
    return {
      x: (sx - view.x - view.w / 2) / this.bodyW + 0.5,
      y: (sy - view.y - view.h / 2) / this.bodyH + 0.5,
    };
  }

  // ---- widżety ----
  text(group, x, y, str, { color = TEXT_COLOR, size = MINIGAME_UI.hintFont, wrap } = {}) {
    const t = this.add
      .text(x, y, str, {
        fontFamily: FONT_FAMILY,
        fontSize: size,
        color,
        wordWrap: wrap ? { width: wrap } : undefined,
      })
      .setOrigin(0, 0);
    this.layer.add(t);
    this.groups[group].push(t);
    return t;
  }

  button(group, x, y, label, color, onClick) {
    const b = this.add
      .text(x, y, label, {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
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
    this.groups[group].push(b);
    return b;
  }

  buildSidePanel() {
    const { x, y } = UI.side;
    const wrap = UI.side.w;
    this.titleText = this.add
      .text(x, y, '', {
        fontFamily: FONT_FAMILY,
        fontSize: MINIGAME_UI.titleFont,
        color: ACCENT_COLOR,
      })
      .setOrigin(0, 0);
    this.layer.add(this.titleText);

    // krok 1
    this.text(
      P.RECON,
      x + 4,
      y + 44,
      'Wskaż typ pojazdu i zaznacz miejsca poszkodowanych na wraku.',
      {
        color: MUTED,
        wrap,
      },
    );
    this.typeButtons = Object.entries(this.cfg.vehicles).map(([id, v], i) => ({
      id,
      btn: this.button(P.RECON, x + 4, y + 130 + i * 50, v.name, v.color, () => {
        this.session.setGuess(id);
        this.logInput('guess', id);
        this.refreshSidePanel();
      }),
    }));
    this.reconInfo = this.text(P.RECON, x + 4, y + 300, '', { wrap });
    this.button(P.RECON, x + 4, y + 490, 'Dalej', ACCENT_COLOR, () => {
      this.logInput('finishRecon');
      this.session.finishRecon();
    });

    // krok 2
    this.safetyInfo = this.text(P.SAFETY, x + 4, y + 44, '', { wrap, size: '18px' });
    this.button(P.SAFETY, x + 4, y + 490, 'Dalej (pomiń zabezpieczenie)', ACCENT_COLOR, () => {
      this.logInput('finishSafety');
      this.session.finishSafety();
    });

    // krok 3
    this.cutInfo = this.text(P.CUT, x + 4, y + 44, '', { wrap, size: '18px' });
    this.statusText = this.text(P.CUT, x + 4, y + 440, '', { color: MUTED, wrap });
  }

  buildInput() {
    const { x, y, w, h } = UI.view;
    this.add
      .rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 0.001)
      .setDepth(this.depthBase + 1)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', (pointer) => this.onViewClick(this.toBody(pointer.x, pointer.y)));
  }

  onViewClick(point) {
    this.logInput(`click:${this.session.phase}`, { x: point.x, y: point.y });
    const s = this.session;
    if (s.phase === P.RECON) {
      const near = this.nearest(this.vehicle.seats, point);
      if (near && near.d <= this.cfg.victimRadius) s.toggleMark(near.item.id);
    } else if (s.phase === P.SAFETY) {
      const wheel = this.nearest(this.vehicle.wheels, point);
      if (wheel && wheel.d <= UI.wheel.hitRadius) s.placeChock(wheel.item.id);
      else s.disconnectBattery(point);
    } else if (s.phase === P.CUT) {
      s.cut(point);
    }
    this.drainPenalties();
    this.refreshSidePanel();
  }

  nearest(items, point) {
    let best = null;
    for (const item of items) {
      const dx = (item.x - point.x) * this.vehicle.length;
      const d = Math.hypot(dx, item.y - point.y);
      if (!best || d < best.d) best = { item, d };
    }
    return best;
  }

  // ---- panel boczny ----
  refreshSidePanel() {
    const s = this.session;
    if (s.phase !== this.shownPhase) {
      this.shownPhase = s.phase;
      for (const [phase, objs] of Object.entries(this.groups)) {
        for (const o of objs) o.setVisible(phase === s.phase);
      }
      this.titleText.setText(PHASE_TITLES[s.phase] ?? '');
    }
    for (const { id, btn } of this.typeButtons) btn.setAlpha(s.guess === id ? 1 : 0.55);
    this.reconInfo.setText(
      `Wybrany typ: ${s.guess ? this.cfg.vehicles[s.guess].name : 'brak'}\n` +
        `Zaznaczeni poszkodowani: ${s.marks.size}\n` +
        `Czas na krok: ${Math.max(0, Math.ceil(this.cfg.phaseSec.recon - s.phaseSec))} s`,
    );
    const hint = s.batteryHint
      ? `Akumulator: ${s.batteryHint}.`
      : 'Akumulator: lokalizacja nieznana.';
    this.safetyInfo.setText(
      `${hint}\n\n` +
        `${s.powerOff ? '✔' : '○'} Odcięcie zasilania (klik w akumulator)\n` +
        `${s.stabilized ? '✔' : '○'} Podkładki pod koła: ${s.chocks.size}/${this.cfg.safety.chocksRequired} (klik w koło)\n\n` +
        `Czas na krok: ${Math.max(0, Math.ceil(this.cfg.phaseSec.safety - s.phaseSec))} s`,
    );
    const lines = s.victimStates.map(
      (v) =>
        `${v.name}: ${v.freed ? 'uwolniony, ' : ''}${STATE_LABELS[v.state]} (${Math.round(v.injury * 100)}%)`,
    );
    const cuts = `Cięcia: ${s.cleanCuts} poprawne, ${s.hazardCuts} w strefie, ${s.missCuts} chybione`;
    this.cutInfo.setText(`${lines.join('\n')}\n\n${cuts}`);
    this.statusText.setText(
      s.isLocked
        ? 'Nożyce pracują…'
        : `Wybierz punkt cięcia (słupki), omijając czerwone, żółte i pomarańczowe strefy. Wymagane cięć na osobę: ${this.cfg.cut.perVictim}.`,
    );
  }

  drainPenalties() {
    for (const p of this.session.drainPenalties()) this.control.run.addPenalty(p.id, p.points);
  }

  // ---- klatka ----
  onUpdate(delta) {
    const s = this.session;
    s.update(delta / 1000);
    this.drainPenalties();
    if (s.isDone) {
      this.finishRun();
      return;
    }
    this.refreshSidePanel();
    this.draw();
    this.report(s.evaluate(false));
  }

  finishRun() {
    this.drainPenalties();
    const { score, success, effects } = this.session.evaluate(true);
    if (success) this.win({ score, effects });
    else this.lose({ score, effects });
  }

  draw() {
    const s = this.session;
    const g = this.bg;
    const { x, y, w, h } = UI.view;
    this.gfx.clear();
    g.clear();
    g.fillStyle(UI.side.fill, UI.side.alpha).fillRect(
      UI.side.x - UI.side.pad,
      UI.side.y - UI.side.pad,
      UI.side.w + 2 * UI.side.pad,
      UI.side.h + 2 * UI.side.pad,
    );
    g.fillStyle(UI.ground, 1).fillRect(x, y, w, h);
    g.lineStyle(3, UI.edge, 1).strokeRect(x, y, w, h);
    this.drawVehicle();
    if (s.phase === P.RECON) this.drawSeats();
    if (s.phase === P.SAFETY) this.drawSafety();
    if (s.phase === P.CUT || s.isDone) this.drawCutPhase();
  }

  drawVehicle() {
    const g = this.gfx;
    const tl = this.toScreen({ x: 0, y: 0 });
    const color = Number.parseInt(this.vehicle.color.slice(1), 16);
    if (!this.wreck) {
      const bg = this.bg;
      bg.fillStyle(color, 1).fillRoundedRect(tl.x, tl.y, this.bodyW, this.bodyH, 22);
      bg.lineStyle(3, 0x0b0f1a, 1).strokeRoundedRect(tl.x, tl.y, this.bodyW, this.bodyH, 22);
    }
    // Uszkodzenia: ciemne plamy zgniotu.
    for (const d of this.session.scenario.damage) {
      const c = this.toScreen(d);
      g.fillStyle(UI.damageColor, UI.damageAlpha).fillEllipse(
        c.x,
        c.y,
        d.r * this.bodyH * 2,
        Math.min(d.r * this.bodyH * 2, this.bodyH * 0.9),
      );
    }
    // Szyby / kabina.
    if (!this.wreck) {
      g.fillStyle(0x0b0f1a, 0.35).fillRoundedRect(
        tl.x + this.bodyW * 0.12,
        tl.y + this.bodyH * 0.18,
        this.bodyW * 0.76,
        this.bodyH * 0.64,
        12,
      );
    }
    for (const wheel of this.vehicle.wheels) {
      const c = this.toScreen(wheel);
      const chocked = this.session.chocks.has(wheel.id);
      g.fillStyle(chocked ? UI.wheel.chocked : UI.wheel.color, 1).fillRect(
        c.x - UI.wheel.w / 2,
        c.y - UI.wheel.h / 2,
        UI.wheel.w,
        UI.wheel.h,
      );
    }
  }

  drawSeats() {
    const g = this.gfx;
    for (const seat of this.vehicle.seats) {
      const c = this.toScreen(seat);
      const marked = this.session.marks.has(seat.id);
      g.lineStyle(3, marked ? UI.marked : 0xc9d1e6, 1).strokeCircle(
        c.x,
        c.y,
        this.cfg.victimRadius * this.bodyH * 0.75,
      );
      if (marked) g.fillStyle(UI.marked, 0.4).fillCircle(c.x, c.y, UI.seatDotRadius * 2.4);
    }
  }

  drawSafety() {
    const g = this.gfx;
    const { battery } = this.vehicle;
    if (this.session.powerOff) {
      const c = this.toScreen(battery);
      g.fillStyle(UI.batteryColor, 0.7).fillCircle(c.x, c.y, UI.seatDotRadius * 1.6);
      g.lineStyle(2, UI.ok, 1).strokeCircle(c.x, c.y, battery.r * this.bodyH);
    }
  }

  drawCutPhase() {
    const g = this.gfx;
    const s = this.session;
    for (const z of s.knownZones) {
      const c = this.toScreen(z);
      const color = UI.zoneColors[z.kind];
      g.fillStyle(color, UI.zoneAlpha).fillCircle(c.x, c.y, z.r * this.bodyH);
      g.lineStyle(2, color, 0.9).strokeCircle(c.x, c.y, z.r * this.bodyH);
    }
    for (const p of this.vehicle.pillars) {
      const c = this.toScreen(p);
      const cut = s.cutPillars.has(p.id);
      g.fillStyle(cut ? UI.ok : 0xe6ecff, 1).fillCircle(c.x, c.y, UI.pillarRadius);
      g.lineStyle(2, 0x0b0f1a, 1).strokeCircle(c.x, c.y, UI.pillarRadius);
    }
    if (s.lastCut && s.isLocked) {
      const c = this.toScreen(s.lastCut);
      const ratio = s.lockSec / this.cfg.cut.durationSec;
      g.lineStyle(3, UI.sparkColors[s.lastCut.result], ratio).strokeCircle(
        c.x,
        c.y,
        10 + (1 - ratio) * 18,
      );
    }
  }
}
