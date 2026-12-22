import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, HEATMAP_UI, SCENE_KEYS } from '../core/config.js';
import { camerasForSlots, monitoredTiles } from '../systems/coverage.js';
import { analyzeHeat, heatColor } from '../systems/heatmap.js';
import {
  VERDICT_COLORS,
  VERDICT_LABELS,
  categoryRows,
  formatMoney,
  formatReaction,
  formatUnits,
  hotspotRows,
  percent,
} from './debriefModel.js';
import { eventBus } from '../core/index.js';
import { MENU_COLORS, addButton, addReplayButtons, addText, starString } from './menuWidgets.js';
import { exportReplay } from '../ui/replayFiles.js';
import { bindingLabel, onBinding } from './keys.js';
import { gradeQuiz, pickQuestions } from '../systems/Quiz.js';
import { QuizPanel } from '../ui/QuizPanel.js';

const LEFT_X = 60;
const LEFT_W = 380;
const TABLE_X = 480;
const TABLE_W = 740;
const TABLE_TOP = 150;
const ROW_H = 30;
const MAX_ROWS = 11;
const COLUMNS = { name: 12, reaction: 330, units: 420, verdict: 640 };
// Widok mapy cieplnej (zamiast tabeli): mapa po lewej, lista obszarów po prawej.
const HEAT_VIEW = {
  top: 122,
  mapTop: 160,
  mapW: 400,
  listX: TABLE_X + 430,
  listW: 310,
  entryH: 92,
  legendW: 200,
  legendSteps: 20,
  scopeW: 150,
  scopeH: 28,
};
const HEAT_COLORS = { empty: 0x0b0f1a, building: 0x3a4a6b, road: 0x1f2a42, camera: 0x4aa8ff };

// Ekran końcowy dyżuru: ocena z podziałem na kategorie, tabela zdarzeń, gwiazdki,
// zdobyty budżet i dalsza droga (rozwój centrum, następny dyżur, powtórka, menu).
export class DebriefScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.DEBRIEF);
  }

  init({ result }) {
    this.result = result;
  }

  create() {
    const { result } = this;
    const shifts = this.registry.get('shifts');
    const progress = this.registry.get('progress');
    const campaign = this.registry.get('campaign');
    const shift = shifts.find((s) => s.id === result.shiftId);
    const passed = result.stars >= 1;
    // Budżet liczymy raz na wynik (scena może być uruchomiona ponownie z tym samym wynikiem).
    // Dyżur z narzędziami balansu (F8) nie zmienia kampanii.
    result.award ??= result.debug
      ? { earned: 0, reduced: true, stars: result.stars, recordBroken: false, debug: true }
      : campaign.awardShift(result);
    // Tryb lekcji: najpierw quiz, potem ocena (nagroda za dyżur jest już zapisana).
    if (this.startQuiz(shift)) return;
    const nextId = progress.next(shift, shifts);
    const campaignDone = passed && nextId === null;
    const cx = GAME_WIDTH / 2;

    addText(
      this,
      cx,
      34,
      passed ? 'Dyżur zakończony' : 'Dyżur niezaliczony',
      34,
      passed ? ACCENT_COLOR : '#ff5d5d',
    ).setOrigin(0.5);
    addText(this, cx, 76, `Dyżur ${shift.order}: ${shift.name}`, 20, MENU_COLORS.muted).setOrigin(
      0.5,
    );

    // Samouczek pokazuje tu ostatni krok i kończy się razem z ekranem oceny.
    eventBus.emit('debrief:shown', { shiftId: result.shiftId });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      eventBus.emit('debrief:closed', { shiftId: result.shiftId }),
    );

    this.drawSummary(result);
    const { replay } = result;
    if (replay) {
      addReplayButtons(this, {
        onWatch: () => this.go(SCENE_KEYS.CITY, { replay }),
        onSave: () => exportReplay(replay),
      });
    }
    this.tableObjs = this.collect(() => this.drawTable(result.report));
    this.heatOn = false;
    this.heatScope = HEATMAP_UI.scopes[0];
    this.heatView = this.add.container(0, 0).setVisible(false);
    this.drawBudget(result.award, campaign.budget, result.quiz);

    if (campaignDone) {
      addText(this, cx, 604, 'Gratulacje! Ukończyłeś całą kampanię.', 22, ACCENT_COLOR).setOrigin(
        0.5,
      );
    } else if (!passed) {
      addText(
        this,
        cx,
        604,
        'Spróbuj ponownie: skróć czas reakcji i dobieraj właściwe jednostki.',
        18,
        MENU_COLORS.muted,
      ).setOrigin(0.5);
    }

    const buttons = [];
    if (passed && nextId) {
      buttons.push({
        label: 'Następny dyżur (Enter)',
        go: () => this.go(SCENE_KEYS.BRIEFING, { shiftId: nextId }),
        key: 'ENTER',
      });
    }
    buttons.push({
      label: 'Rozwój centrum (U)',
      go: () => this.go(SCENE_KEYS.UPGRADES, { nextShiftId: passed && nextId ? nextId : shift.id }),
      key: 'U',
    });
    buttons.push({
      label: 'Powtórz (R)',
      go: () => this.go(SCENE_KEYS.BRIEFING, { shiftId: shift.id }),
      key: 'R',
    });
    buttons.push({
      label: `Menu (${bindingLabel(this, 'close')})`,
      go: () => this.go(SCENE_KEYS.MENU),
      action: 'close',
    });
    buttons.push({
      label: `Mapa ciepła (${bindingLabel(this, 'heatmap')})`,
      go: () => this.toggleHeat(),
      action: 'heatmap',
      repeat: true,
      id: 'heat',
    });
    this.addButtons(buttons);
  }

  // -> true, gdy otwarto quiz; po nim scena startuje ponownie z result.quiz.
  startQuiz(shift) {
    const { result } = this;
    const lesson = this.registry.get('lesson');
    if (!lesson.session.active || result.quiz) return false;
    const { quiz, balance } = this.registry.get('data');
    const { session } = lesson;
    const questions = pickQuestions({
      questions: quiz.questions,
      types: (result.incidentPoints ?? []).map((p) => p.type),
      count: balance.quiz.questionsPerShift,
      seed: session.seedFor(shift.id),
      used: session.usedQuestionIds(),
    });
    const factor = result.debug
      ? 0
      : result.award.reduced
        ? balance.scoring.budget.replayFraction
        : 1;
    const panel = new QuizPanel({
      questions,
      sources: quiz.sources,
      grade: (given) => {
        result.quiz = gradeQuiz(questions, given, balance.quiz, factor);
        this.registry.get('campaign').awardQuiz(result.quiz.bonus);
        if (!result.debug) {
          session.addRecord({ result, shiftName: shift.name, quiz: result.quiz });
        }
        const { correct, total, bonus } = result.quiz;
        eventBus.emit('quiz:completed', { shiftId: shift.id, correct, total, bonus });
        return result.quiz;
      },
      onExport: lesson.exportCsv,
      onDone: () => this.scene.restart({ result }),
    });
    const cleanup = () => panel.destroy();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    return true;
  }

  // Obiekty dodane do sceny przez fn (do ukrywania całego widoku naraz).
  collect(fn) {
    const before = this.children.list.length;
    fn();
    return this.children.list.slice(before);
  }

  toggleHeat() {
    this.heatOn = !this.heatOn;
    for (const o of this.tableObjs) o.setVisible(!this.heatOn);
    this.heatView.setVisible(this.heatOn);
    const key = bindingLabel(this, 'heatmap');
    this.heatButton?.text.setText(this.heatOn ? `Tabela zdarzeń (${key})` : `Mapa ciepła (${key})`);
    if (this.heatOn) this.drawHeat();
  }

  // Punkty i kamery dla wybranego zakresu: ten dyżur albo cała kampania.
  heatInput(scope) {
    const { result } = this;
    const campaign = this.registry.get('campaign');
    const shifts = this.registry.get('shifts');
    const { cameras } = this.registry.get('data');
    const effects = campaign.effects();
    const bonus = { fovDeg: effects.cameraFovDeg, rangeTiles: effects.cameraRangeTiles };
    const shift = shifts.find((s) => s.id === result.shiftId);
    const base =
      scope === 'shift'
        ? shift.start.cameras
        : [...new Set(shifts.flatMap((s) => s.start.cameras))];
    const points =
      scope === 'shift'
        ? (result.incidentPoints ?? campaign.shiftHeat(result.shiftId))
        : campaign.campaignHeat();
    const map = this.registry.get('cityMap');
    return {
      points,
      cameras: camerasForSlots(map, cameras, [...base, ...campaign.cameraSlots], bonus),
    };
  }

  drawHeat() {
    const map = this.registry.get('cityMap');
    const { balance } = this.registry.get('data');
    const cfg = balance.heatmap;
    const { points, cameras } = this.heatInput(this.heatScope);
    const analysis = analyzeHeat({ points, map, cameras, cfg });
    const view = this.heatView;
    view.removeAll(true);
    const put = (o) => view.add(o);
    const px = Math.floor(HEAT_VIEW.mapW / map.width);
    const g = this.add.graphics();
    put(g);
    const mx = TABLE_X;
    const my = HEAT_VIEW.mapTop;

    // Przełącznik zakresu.
    HEATMAP_UI.scopes.forEach((scope, i) => {
      const active = scope === this.heatScope;
      const b = addButton(this, {
        x: TABLE_X + HEAT_VIEW.scopeW / 2 + i * (HEAT_VIEW.scopeW + 12),
        y: HEAT_VIEW.top + HEAT_VIEW.scopeH / 2,
        width: HEAT_VIEW.scopeW,
        height: HEAT_VIEW.scopeH,
        label: HEATMAP_UI.scopeLabels[scope],
        size: 15,
        onClick: () => {
          this.heatScope = scope;
          this.drawHeat();
        },
      });
      b.text.setColor(active ? ACCENT_COLOR : MENU_COLORS.muted);
      put(b.bg);
      put(b.text);
    });

    // Mapa: kafle budynków i dróg, plamy ciepła, kamery, pierścienie obszarów.
    g.fillStyle(HEAT_COLORS.empty, 1).fillRect(mx, my, map.width * px, map.height * px);
    for (const t of monitoredTiles(map)) {
      g.fillStyle(t.building ? HEAT_COLORS.building : HEAT_COLORS.road, 1);
      g.fillRect(mx + t.x * px, my + t.y * px, px, px);
    }
    analysis.grid.cells.forEach((v, i) => {
      const c = analysis.max > 0 ? heatColor(v / analysis.max, HEATMAP_UI) : null;
      if (!c) return;
      g.fillStyle(c.color, c.alpha);
      g.fillRect(mx + (i % map.width) * px, my + Math.floor(i / map.width) * px, px, px);
    });
    g.fillStyle(HEAT_COLORS.camera, 1);
    for (const cam of cameras)
      g.fillCircle(mx + (cam.position.x + 0.5) * px, my + (cam.position.y + 0.5) * px, 3);
    analysis.hotspots.forEach((h, i) => {
      const color = h.deadZone ? HEATMAP_UI.deadZoneColor : 0xffffff;
      const cx = mx + (h.x + 0.5) * px;
      const cy = my + (h.y + 0.5) * px;
      g.lineStyle(2, color, 1).strokeCircle(cx, cy, cfg.deadZoneRadiusTiles * px);
      put(
        addText(this, cx, cy, String(i + 1), 14, '#ffffff')
          .setOrigin(0.5)
          .setStroke('#000000', 3),
      );
    });

    // Legenda pod mapą.
    const ly = my + map.height * px + 10;
    const stepW = HEAT_VIEW.legendW / HEAT_VIEW.legendSteps;
    for (let i = 0; i < HEAT_VIEW.legendSteps; i++) {
      const c = heatColor((i + 1) / HEAT_VIEW.legendSteps, { ...HEATMAP_UI, minShare: 0 });
      g.fillStyle(c.color, c.alpha + 0.2).fillRect(mx + i * stepW, ly, stepW, 10);
    }
    put(addText(this, mx, ly + 12, HEATMAP_UI.legendLabels.cold, 13, MENU_COLORS.muted));
    put(
      addText(
        this,
        mx + HEAT_VIEW.legendW,
        ly + 12,
        HEATMAP_UI.legendLabels.hot,
        13,
        MENU_COLORS.muted,
      ).setOrigin(1, 0),
    );
    put(
      addText(
        this,
        mx + HEAT_VIEW.legendW + 16,
        ly - 2,
        'niebieskie punkty: kamery AI',
        13,
        MENU_COLORS.muted,
      ),
    );

    this.drawHotspotList(put, analysis, map);
  }

  drawHotspotList(put, analysis, map) {
    const x = HEAT_VIEW.listX;
    put(addText(this, x, HEAT_VIEW.top, 'Najgorętsze obszary', 18, ACCENT_COLOR));
    if (analysis.hotspots.length === 0) {
      put(addText(this, x, HEAT_VIEW.mapTop, 'Brak zgłoszeń do pokazania.', 16, MENU_COLORS.muted));
      return;
    }
    hotspotRows(analysis.hotspots, map).forEach((row, i) => {
      const y = HEAT_VIEW.mapTop + i * HEAT_VIEW.entryH;
      put(
        this.add
          .rectangle(x - 8, y - 4, HEAT_VIEW.listW, HEAT_VIEW.entryH - 8, 0x121a2b)
          .setOrigin(0, 0),
      );
      const wrap = { wordWrap: { width: HEAT_VIEW.listW - 24 } };
      put(addText(this, x, y, `${row.rank}. ${row.label}`, 16, undefined, wrap));
      put(addText(this, x, y + 40, `Zgłoszeń w okolicy: ${row.incidents}`, 14, MENU_COLORS.muted));
      if (row.hint) put(addText(this, x, y + 62, row.hint, 15, '#ff5d5d'));
    });
  }

  // Lewa kolumna: gwiazdki, wynik, kategorie z paskami, liczby szczegółowe.
  drawSummary(result) {
    const { report } = result;
    addText(this, LEFT_X + LEFT_W / 2, 140, starString(result.stars), 52, ACCENT_COLOR).setOrigin(
      0.5,
    );
    if (!report) return;
    addText(this, LEFT_X + LEFT_W / 2, 200, `Wynik: ${report.score} pkt`, 26, undefined).setOrigin(
      0.5,
    );

    let y = 246;
    for (const c of categoryRows(report)) {
      addText(this, LEFT_X, y, c.label, 16);
      addText(
        this,
        LEFT_X + LEFT_W,
        y,
        `${percent(c.score)} · ${c.points} pkt`,
        16,
        MENU_COLORS.muted,
      ).setOrigin(1, 0);
      this.add.rectangle(LEFT_X, y + 30, LEFT_W, 8, 0x1a2438).setOrigin(0, 0.5);
      this.add
        .rectangle(
          LEFT_X,
          y + 30,
          Math.max(2, LEFT_W * c.score),
          8,
          Phaser.Display.Color.HexStringToColor(ACCENT_COLOR).color,
        )
        .setOrigin(0, 0.5);
      y += 56;
    }
    const lines = [
      `Uratowane osoby: ${report.peopleSaved} (+${report.peoplePoints} pkt)`,
      ...(report.patientsTotal > 0
        ? [`Przewiezieni poszkodowani: ${report.patientsDelivered}/${report.patientsTotal}`]
        : []),
      `Straty w infrastrukturze: ${Math.round(report.infrastructureLoss)}`,
      `Czas dyżuru: ${Math.round(result.elapsedSec)} s`,
    ];
    addText(this, LEFT_X, y + 4, lines.join('\n'), 16, MENU_COLORS.muted, { lineSpacing: 6 });
  }

  // Prawa kolumna: tabela zdarzeń (czas reakcji, dobór jednostek, werdykt).
  drawTable(report) {
    if (!report) return;
    const head = { color: MENU_COLORS.muted };
    addText(this, TABLE_X + COLUMNS.name, TABLE_TOP - 28, 'Zdarzenie', 15, head.color);
    addText(this, TABLE_X + COLUMNS.reaction, TABLE_TOP - 28, 'Reakcja', 15, head.color);
    addText(this, TABLE_X + COLUMNS.units, TABLE_TOP - 28, 'Jednostki', 15, head.color);
    addText(this, TABLE_X + COLUMNS.verdict, TABLE_TOP - 28, 'Werdykt', 15, head.color);

    const shown = report.rows.slice(0, MAX_ROWS);
    shown.forEach((row, i) => {
      const y = TABLE_TOP + i * ROW_H;
      if (i % 2 === 0) {
        this.add.rectangle(TABLE_X, y, TABLE_W, ROW_H, 0x121a2b).setOrigin(0, 0);
      }
      const ty = y + ROW_H / 2;
      addText(this, TABLE_X + COLUMNS.name, ty, row.name, 16).setOrigin(0, 0.5);
      addText(this, TABLE_X + COLUMNS.reaction, ty, formatReaction(row.reactionSec), 16).setOrigin(
        0,
        0.5,
      );
      addText(this, TABLE_X + COLUMNS.units, ty, formatUnits(row), 15).setOrigin(0, 0.5);
      addText(
        this,
        TABLE_X + COLUMNS.verdict,
        ty,
        VERDICT_LABELS[row.verdict],
        16,
        VERDICT_COLORS[row.verdict],
      ).setOrigin(0, 0.5);
    });
    const hidden = report.rows.length - shown.length;
    if (hidden > 0) {
      addText(
        this,
        TABLE_X + COLUMNS.name,
        TABLE_TOP + MAX_ROWS * ROW_H + 6,
        `… i ${hidden} więcej`,
        15,
        MENU_COLORS.muted,
      );
    }
  }

  drawBudget(award, total, quiz) {
    const x = TABLE_X;
    const y = 520;
    this.add.rectangle(x, y, TABLE_W, 64, 0x121a2b).setOrigin(0, 0).setStrokeStyle(2, 0x3ddc97);
    addText(
      this,
      x + 20,
      y + 12,
      `Zdobyty budżet: +${formatMoney(award.earned)}`,
      24,
      ACCENT_COLOR,
    );
    const baseNote = award.debug
      ? 'tryb testowy (narzędzia balansu): wynik nie został zapisany'
      : award.reduced
        ? 'powtórka lub dyżur niezaliczony: obniżona stawka'
        : 'pełna stawka';
    const note = quiz
      ? `${baseNote} · quiz ${quiz.correct}/${quiz.total}: +${formatMoney(quiz.bonus)}`
      : baseNote;
    addText(this, x + 20, y + 42, note, 13, MENU_COLORS.muted);
    addText(this, x + TABLE_W - 20, y + 32, `Na koncie: ${formatMoney(total)}`, 22).setOrigin(
      1,
      0.5,
    );
  }

  addButtons(buttons) {
    const gap = 16;
    const width = Math.min(
      240,
      (GAME_WIDTH - 2 * gap - (buttons.length - 1) * gap) / buttons.length,
    );
    const left =
      GAME_WIDTH / 2 - (buttons.length * width + (buttons.length - 1) * gap) / 2 + width / 2;
    buttons.forEach((b, i) => {
      const made = addButton(this, {
        x: left + i * (width + gap),
        y: GAME_HEIGHT - 50,
        width,
        height: 52,
        label: b.label,
        size: 18,
        onClick: b.go,
      });
      if (b.id === 'heat') this.heatButton = made;
      if (b.action) onBinding(this, b.action, b.go, { once: !b.repeat });
      else if (b.repeat) this.input.keyboard.on(`keydown-${b.key}`, b.go);
      else this.input.keyboard.once(`keydown-${b.key}`, b.go);
    });
  }

  go(scene, data) {
    this.scene.start(scene, data);
  }
}
