import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { CHALLENGE_NAMES } from '../systems/challengeShift.js';
import { el } from '../ui/dom.js';
import { compareWithBest } from './challengeResultModel.js';
import { bindingLabel, onBinding } from './keys.js';
import { formatClock } from './mainMenuModel.js';
import { MENU_COLORS, addButton, addReplayButtons, addText } from './menuWidgets.js';
import { exportReplay } from '../ui/replayFiles.js';

const TABLE_X = 340;
const TABLE_W = 600;
const TABLE_TOP = 300;
const ROW_H = 28;
const COLUMNS = { rank: 14, name: 70, time: 300, people: 390, date: 470 };
const INPUT_Y = 214;

// Wspólny ekran wyniku trybu bez końca i wyzwania dnia: porównanie z najlepszym i tabela 10.
export class ChallengeResultScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.CHALLENGE_RESULT);
  }

  init({ result }) {
    this.result = result;
  }

  create() {
    const { result } = this;
    const board = result.mode;
    const table = this.registry.get('leaderboard');
    const cx = GAME_WIDTH / 2;
    // Wpis powstaje raz na wynik; narzędzia balansu (F8) nie trafiają do tabeli.
    if (!result.debug) result.record ??= table.add(board, result);
    const record = result.record ?? null;

    const title = `${CHALLENGE_NAMES[board]}${board === 'daily' ? ` · ${result.date}` : ''}`;
    addText(this, cx, 40, title, 30, ACCENT_COLOR).setOrigin(0.5);
    addText(
      this,
      cx,
      96,
      `Czas przetrwania: ${formatClock(result.timeSec)}   ·   Uratowane osoby: ${result.peopleSaved}`,
      28,
    ).setOrigin(0.5);

    const comparison = compareWithBest(result, record ? record.previousBest : table.best(board));
    addText(
      this,
      cx,
      140,
      result.debug
        ? 'Tryb testowy (narzędzia balansu): wynik nie został zapisany.'
        : comparison.text,
      18,
      !result.debug && comparison.record ? ACCENT_COLOR : MENU_COLORS.muted,
    ).setOrigin(0.5);
    if (record) {
      const place = record.rank ? `Miejsce w tabeli: ${record.rank}` : 'Poza pierwszą dziesiątką';
      addText(this, cx, 172, place, 18).setOrigin(0.5);
    }

    const { replay } = result;
    if (replay) {
      addReplayButtons(this, {
        onWatch: () => this.scene.start(SCENE_KEYS.CITY, { replay }),
        onSave: () => exportReplay(replay),
      });
    }

    this.rows = [];
    this.drawTable(board);
    if (record?.rank) this.createNameInput(board, record.entry.id);

    const again = () => this.scene.start(SCENE_KEYS.CITY, { challenge: board });
    const menu = () => this.scene.start(SCENE_KEYS.MENU);
    const buttons = [
      { x: cx - 140, label: 'Jeszcze raz (R)', go: again },
      { x: cx + 140, label: `Menu (${bindingLabel(this, 'close')})`, go: menu },
    ];
    for (const b of buttons) {
      addButton(this, {
        x: b.x,
        y: GAME_HEIGHT - 50,
        width: 250,
        height: 52,
        label: b.label,
        size: 18,
        onClick: b.go,
      });
    }
    this.input.keyboard.once('keydown-R', again);
    onBinding(this, 'close', menu, { once: true });
  }

  // Tabela 10 najlepszych; po zmianie nazwy rysowana od nowa.
  drawTable(board) {
    for (const o of this.rows) o.destroy();
    this.rows = [];
    const table = this.registry.get('leaderboard');
    const mine = this.result.record?.entry.id;
    const cell = (x, y, text, color) => {
      const t = addText(this, TABLE_X + x, y, String(text), 16, color).setOrigin(0, 0.5);
      this.rows.push(t);
    };
    const head = TABLE_TOP - 24;
    cell(COLUMNS.rank, head, '#', MENU_COLORS.muted);
    cell(COLUMNS.name, head, 'Gracz', MENU_COLORS.muted);
    cell(COLUMNS.time, head, 'Czas', MENU_COLORS.muted);
    cell(COLUMNS.people, head, 'Osoby', MENU_COLORS.muted);
    cell(COLUMNS.date, head, 'Data', MENU_COLORS.muted);
    table.entries(board).forEach((e, i) => {
      const y = TABLE_TOP + i * ROW_H + ROW_H / 2;
      if (i % 2 === 0) {
        this.rows.push(this.add.rectangle(TABLE_X, y, TABLE_W, ROW_H, 0x121a2b).setOrigin(0, 0.5));
      }
      const color = e.id === mine ? ACCENT_COLOR : undefined;
      cell(COLUMNS.rank, y, i + 1, color);
      cell(COLUMNS.name, y, e.name, color);
      cell(COLUMNS.time, y, formatClock(e.timeSec), color);
      cell(COLUMNS.people, y, e.peopleSaved, color);
      cell(COLUMNS.date, y, e.date, color);
    });
  }

  // Pole HTML nad canvasem: nazwa gracza dla właśnie zapisanego wyniku.
  createNameInput(board, entryId) {
    const table = this.registry.get('leaderboard');
    const form = el('form', 'score-name');
    const input = el('input', 'score-name__input');
    input.value = table.playerName;
    input.maxLength = table.cfg.nameMaxLength;
    input.setAttribute('aria-label', 'Nazwa gracza');
    const submit = el('button', 'btn', 'Zapisz nazwę');
    submit.type = 'submit';
    form.append(input, submit);
    document.getElementById('game').append(form);

    const save = () => {
      input.value = table.rename(board, entryId, input.value);
      this.drawTable(board);
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      save();
      input.blur();
    });
    input.addEventListener('change', save);
    // Pisanie w polu nie może uruchamiać skrótów gry.
    for (const type of ['keydown', 'keyup']) {
      form.addEventListener(type, (e) => e.stopPropagation());
    }

    const place = () => {
      const r = this.game.canvas.getBoundingClientRect();
      form.style.left = `${r.left + r.width / 2}px`;
      form.style.top = `${r.top + (r.height * INPUT_Y) / GAME_HEIGHT}px`;
    };
    place();
    window.addEventListener('resize', place);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('resize', place);
      form.remove();
    });
  }
}
