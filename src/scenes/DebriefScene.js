import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import {
  VERDICT_COLORS,
  VERDICT_LABELS,
  categoryRows,
  formatMoney,
  formatReaction,
  formatUnits,
  percent,
} from './debriefModel.js';
import { eventBus } from '../core/index.js';
import { MENU_COLORS, addButton, addText, starString } from './menuWidgets.js';

const LEFT_X = 60;
const LEFT_W = 380;
const TABLE_X = 480;
const TABLE_W = 740;
const TABLE_TOP = 150;
const ROW_H = 30;
const MAX_ROWS = 11;
const COLUMNS = { name: 12, reaction: 330, units: 420, verdict: 640 };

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
    this.drawTable(result.report);
    this.drawBudget(result.award, campaign.budget);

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
    buttons.push({ label: 'Menu (Esc)', go: () => this.go(SCENE_KEYS.MENU), key: 'ESC' });
    this.addButtons(buttons);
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

  drawBudget(award, total) {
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
    const note = award.debug
      ? 'tryb testowy (narzędzia balansu): wynik nie został zapisany'
      : award.reduced
        ? 'powtórka lub dyżur niezaliczony: obniżona stawka'
        : 'pełna stawka';
    addText(this, x + 20, y + 42, note, 13, MENU_COLORS.muted);
    addText(this, x + TABLE_W - 20, y + 32, `Na koncie: ${formatMoney(total)}`, 22).setOrigin(
      1,
      0.5,
    );
  }

  addButtons(buttons) {
    const width = 240;
    const gap = 16;
    const left =
      GAME_WIDTH / 2 - (buttons.length * width + (buttons.length - 1) * gap) / 2 + width / 2;
    buttons.forEach((b, i) => {
      addButton(this, {
        x: left + i * (width + gap),
        y: GAME_HEIGHT - 50,
        width,
        height: 52,
        label: b.label,
        size: 18,
        onClick: b.go,
      });
      this.input.keyboard.once(`keydown-${b.key}`, b.go);
    });
  }

  go(scene, data) {
    this.scene.start(scene, data);
  }
}
