import {
  ACCENT_COLOR,
  FIREFIGHT_UI,
  FONT_FAMILY,
  MINIGAME_UI,
  TEXT_COLOR,
} from '../core/config.js';
import { eventBus } from '../core/EventBus.js';
import { createSeededRng } from '../core/seededRng.js';
import { buildScenario } from '../systems/FirefightLogic.js';
import { FIREFIGHT_PHASES as P, FirefightSession } from '../systems/FirefightSession.js';
import { MinigameBase } from './MinigameBase.js';

const UI = FIREFIGHT_UI;
const MUTED = '#8a96b0';
const hashString = (s) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

// Taktyczne gaszenie: rozpoznanie -> środek -> jednostki -> akcja (strumień, ewakuacja,
// zagrożenie strażaka). Cała logika w FirefightSession; tu tylko rysowanie i wejście.
export class FirefightMinigame extends MinigameBase {
  static TYPE = 'firefight';

  constructor() {
    super(FirefightMinigame.TYPE, 'Taktyczne gaszenie');
  }

  onStart(params) {
    const { balance } = this.registry.get('data');
    this.cfg = balance.minigames.types[FirefightMinigame.TYPE];
    const { extra } = params;
    const seed = this.cfg.seed ^ hashString(params.incidentId ?? String(Date.now()));
    const rng = createSeededRng(seed);
    const scenario = buildScenario({
      cfg: this.cfg,
      fireBalance: balance.fire,
      template: extra.template,
      severity: extra.incident?.severity ?? this.cfg.debugSeverity,
      fireTiles: extra.fireTiles,
      rng,
    });
    this.session = new FirefightSession({
      cfg: this.cfg,
      scenario,
      rng,
      durationSec: params.durationSec,
      penalties: balance.minigames.penalties,
    });
    this.depthBase = MINIGAME_UI.depth + 1;
    this.layer = this.add.container(0, 0).setDepth(this.depthBase + 1);
    this.gfx = this.add.graphics().setDepth(this.depthBase);
    this.units = this.cfg.units.default;
    this.shownPhase = null;
    this.lastDistress = 'pending';
  }

  onUpdate(delta) {
    const s = this.session;
    s.update(delta / 1000);
    for (const p of s.drainPenalties()) this.control.run.addPenalty(p.id, p.points);
    this.announceDistress();
    if (s.phase !== this.shownPhase) this.enterPhase(s.phase);
    this.gfx.clear();
    this.drawBuilding();
    if (s.phase === P.OPERATION) this.updateOperation();
    if (s.phase !== P.DONE) this.report(s.evaluate(false));
    if (s.isDone) this.finishRun();
  }

  // Decyzja gracza: wykonanie w sesji i wpis do dziennika, gdy została przyjęta.
  pick(action, value) {
    const s = this.session;
    const ok = {
      agent: () => s.chooseAgent(value),
      units: () => s.chooseUnits(value),
      exit: () => s.sendGroup(value),
      distress: () => s.pressDistress(),
    }[action]();
    if (ok !== false) this.logInput(action, value ?? null);
  }

  // Zmiana stanu zagrożenia strażaka -> zdarzenie (komunikat radiowy, alarm).
  announceDistress() {
    const state = this.session.distress?.state;
    if (!state || state === this.lastDistress) return;
    this.lastDistress = state;
    const { incidentId, unitId } = this.params;
    eventBus.emit('minigame:distress', { type: 'firefight', incidentId, unitId, state });
  }

  finishRun() {
    const { score, effects, success } = this.session.evaluate(true);
    if (success) this.win({ score, effects });
    else this.lose({ score, effects });
  }

  // ---- budowanie warstwy UI dla fazy ----
  enterPhase(phase) {
    this.shownPhase = phase;
    this.layer.removeAll(true);
    this.opTexts = null;
    this.phaseTimer = null;
    if (phase === P.RECON) this.buildRecon();
    else if (phase === P.AGENT) this.buildAgent();
    else if (phase === P.UNITS) this.buildUnits();
    else if (phase === P.OPERATION) this.buildOperation();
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
        padding: { x: 18, y: 10 },
        align: 'center',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', onClick);
    this.layer.add(b);
    return b;
  }

  sidePanel(title) {
    const { x, y } = UI.side;
    this.text(x, y, title, { color: ACCENT_COLOR, size: MINIGAME_UI.titleFont });
    return { x: x + 4, y: y + 52 };
  }

  buildRecon() {
    const { scenario } = this.session;
    const { x, y } = this.sidePanel('1. Rozpoznanie');
    const className = this.cfg.fireClasses[scenario.fireClass].name;
    const bars =
      '■'.repeat(scenario.intensity) + '□'.repeat(this.balanceMax() - scenario.intensity);
    this.text(x, y, `Rodzaj ognia:\n${className}`, { size: '20px', wrap: UI.side.w });
    this.text(x, y + 90, `Intensywność: ${bars}`, { size: '20px' });
    this.text(x, y + 130, `Zagrożone osoby: ${scenario.people}`, { size: '20px' });
    this.text(x, y + 170, `Ogniska: ${scenario.hotspots.length}`, { size: '20px' });
    this.button(x + 150, y + 290, 'Wybierz środek gaśniczy', ACCENT_COLOR, () => {
      this.logInput('advance');
      this.session.advance();
    });
    this.phaseTimer = this.text(x, y + 350, '', { color: MUTED });
  }

  balanceMax() {
    return this.registry.get('data').balance.fire.maxIntensity;
  }

  buildAgent() {
    const { x, y } = this.sidePanel('2. Środek gaśniczy');
    Object.entries(this.cfg.agents).forEach(([id, a], i) => {
      const top = y + i * 110;
      this.button(x + 90, top + 20, a.name, a.color, () => this.pick('agent', id), '22px');
      this.text(x + 190, top, a.hint, { color: MUTED, wrap: UI.side.w - 200 });
    });
    this.text(
      x,
      y + 350,
      `Typ ognia: ${this.cfg.fireClasses[this.session.scenario.fireClass].name}`,
      {
        wrap: UI.side.w,
      },
    );
    this.phaseTimer = this.text(x, y + 400, '', { color: MUTED });
  }

  buildUnits() {
    const { x, y } = this.sidePanel('3. Liczba jednostek');
    this.text(x, y, 'Oszacuj, ile jednostek potrzeba\nprzy tej intensywności i liczbie ognisk.', {
      wrap: UI.side.w,
    });
    const { min, max } = this.cfg.units;
    this.unitsLabel = this.text(x + 210, y + 110, '', { size: '44px', origin: [0.5, 0.5] });
    const set = (n) => {
      this.units = Math.min(max, Math.max(min, n));
      this.unitsLabel.setText(String(this.units));
    };
    set(this.units);
    this.button(x + 100, y + 110, '−', UI.stepperButton, () => set(this.units - 1), '28px');
    this.button(x + 320, y + 110, '+', UI.stepperButton, () => set(this.units + 1), '28px');
    this.button(x + 210, y + 220, 'Zatwierdź i rozpocznij akcję', ACCENT_COLOR, () =>
      this.pick('units', this.units),
    );
    this.phaseTimer = this.text(x, y + 290, '', { color: MUTED });
  }

  buildOperation() {
    const { side, plan } = UI;
    this.text(side.x, side.y, '4. Akcja', { color: ACCENT_COLOR, size: MINIGAME_UI.titleFont });
    this.text(plan.x, plan.y - 28, 'Ewakuacja: wskaż bezpieczne wyjście', { color: MUTED });
    this.opTexts = {
      tank: this.text(side.x + 4, plan.y + plan.h + 150, '', { size: '16px' }),
      evac: this.text(side.x + 4, plan.y + plan.h + 20, '', { size: '18px', wrap: side.w }),
      info: this.text(side.x + 4, plan.y + plan.h + 100, '', { color: MUTED, wrap: side.w }),
    };
    this.exitButtons = this.session.evac.exits.map((exit, i, all) => {
      const cx = plan.x + (plan.w / (all.length + 1)) * (i + 1);
      const zone = this.add
        .rectangle(cx, plan.y + plan.h, UI.exit.w, UI.exit.h, UI.exit.idle)
        .setInteractive({ useHandCursor: true })
        .on('pointerup', () => this.pick('exit', exit.id));
      const label = this.text(cx, plan.y + plan.h, exit.id, {
        color: '#0b0f1a',
        origin: [0.5, 0.5],
      });
      this.layer.add(zone);
      return { exit, zone, label, cx };
    });
    this.distressBtn = this.button(
      UI.distressButton.x,
      UI.distressButton.y,
      'ZAGROŻENIE STRAŻAKA',
      UI.distressButton.color,
      () => this.pick('distress'),
      '22px',
    );
    this.distressBtn.setVisible(false);
  }

  // ---- rysowanie ----
  drawBuilding() {
    const { x, y, w, h, fill, edge } = UI.building;
    const g = this.gfx;
    const side = UI.side;
    g.fillStyle(side.fill, side.alpha).fillRect(
      side.x - side.pad,
      side.y - side.pad,
      side.w + 2 * side.pad,
      side.h + 2 * side.pad,
    );
    g.fillStyle(fill, 1).fillRect(x, y, w, h);
    g.lineStyle(3, edge, 1).strokeRect(x, y, w, h);
    const s = this.session;
    const phaseLabel = s.phaseRemainingSec !== null ? `${Math.ceil(s.phaseRemainingSec)} s` : '';
    if (this.phaseTimer)
      this.phaseTimer.setText(phaseLabel ? `Czas na decyzję: ${phaseLabel}` : '');
    // Widok z góry: ogniska widoczne od rozpoznania (z mniejszą dokładnością niż w akcji).
    const sim = s.sim;
    const hotspots = sim ? sim.hotspots : s.scenario.hotspots;
    const flicker = Math.floor(this.time.now / UI.flickerMs);
    hotspots.forEach((hs, i) => {
      if (hs.hp <= 0) return;
      const r = UI.hotspotMaxRadius * (0.35 + 0.65 * (hs.hp / hs.maxHp));
      const wobble = ((flicker + i) % 3) * 2;
      g.fillStyle(UI.fireColors[(flicker + i) % UI.fireColors.length], 0.9);
      g.fillCircle(x + hs.x * w, y + hs.y * h, r + wobble);
    });
  }

  updateOperation() {
    const s = this.session;
    const { x, y, w, h } = UI.building;
    const pointer = this.input.activePointer;
    const nx = (pointer.x - x) / w;
    const ny = (pointer.y - y) / h;
    const inside = nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1;
    const firing = pointer.isDown && inside;
    s.aim(nx, ny, firing);
    const sim = s.sim;
    const g = this.gfx;
    const color = Number.parseInt(this.cfg.agents[s.agent].color.slice(1), 16);
    if (firing && sim.tank > 0) {
      g.lineStyle(UI.streamWidth, color, 0.85).lineBetween(
        UI.nozzle.x,
        UI.nozzle.y,
        pointer.x,
        pointer.y,
      );
      g.fillStyle(color, 0.4).fillCircle(pointer.x, pointer.y, sim.cfg.streamRadius * w);
    } else if (inside) {
      g.lineStyle(2, color, 0.6).strokeCircle(pointer.x, pointer.y, sim.cfg.streamRadius * w);
    }
    this.drawPlan();
    this.refreshOperationTexts();
  }

  drawPlan() {
    const { plan, exit: exitUi, groupDot, smokeColor } = UI;
    const g = this.gfx;
    const { evac } = this.session;
    g.fillStyle(plan.fill, 1).fillRect(plan.x, plan.y, plan.w, plan.h);
    g.lineStyle(3, plan.edge, 1).strokeRect(plan.x, plan.y, plan.w, plan.h);
    for (const { exit, zone, cx } of this.exitButtons) {
      if (exit.smoke && !exit.discovered) {
        g.fillStyle(smokeColor, 0.7).fillCircle(cx, plan.y + plan.h - 24, 22);
      }
      const known = evac.exits.find((e) => e.id === exit.id);
      zone.setFillStyle(known.discovered ? exitUi.blocked : exitUi.idle);
    }
    evac.waiting.forEach((size, i) => {
      g.fillStyle(0xffffff, 1).fillCircle(plan.x + 24 + i * 26, plan.y + 24, groupDot + size);
    });
    for (const t of evac.transit) {
      const cxExit = this.exitButtons.find((b) => b.exit.id === t.exitId).cx;
      const total = t.ok ? this.cfg.evacuation.travelSec : this.cfg.evacuation.wrongExitDelaySec;
      const k = 1 - t.remaining / total;
      g.fillStyle(t.ok ? exitUi.ok : exitUi.blocked, 1).fillCircle(
        cxExit,
        plan.y + plan.h - 20 - 80 * (t.ok ? k : 1 - k),
        groupDot,
      );
    }
  }

  refreshOperationTexts() {
    const s = this.session;
    const { sim, evac, distress } = s;
    const t = this.opTexts;
    t.evac.setText(
      `Uratowani: ${evac.saved}/${s.scenario.people}   Straceni: ${evac.lost}   Czeka: ${evac.waiting.reduce((a, b) => a + b, 0)}`,
    );
    t.tank.setText(
      `Środek: ${'█'.repeat(Math.ceil(sim.tankRatio * 20)).padEnd(20, '░')}  Jednostki: ${s.units}`,
    );
    t.info.setText(
      `Postęp gaszenia: ${Math.round(Math.max(0, sim.progress) * 100)}%` +
        (sim.wrongAgentHit ? '\nUWAGA: ten środek podsyca ten rodzaj ognia!' : '') +
        (sim.outOfAgent && !sim.extinguished ? '\nBrak środka gaśniczego.' : ''),
    );
    t.info.setColor(sim.wrongAgentHit ? hex(UI.exit.blocked) : MUTED);
    const active = distress.state === 'active';
    this.distressBtn.setVisible(active);
    if (active) {
      this.distressBtn.setText(`ZAGROŻENIE STRAŻAKA  ${Math.ceil(distress.remainingSec)} s`);
    }
  }
}
