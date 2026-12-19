import { CameraPreviewPanel } from './CameraPreviewPanel.js';
import { DispatchPanel } from './DispatchPanel.js';
import { Hotkeys } from './Hotkeys.js';
import { IncidentList } from './IncidentList.js';
import { AudioPanel } from './AudioPanel.js';
import { Narrator } from './Narrator.js';
import { RadioLog } from './RadioLog.js';
import { StageLayout } from './StageLayout.js';
import { TopBar } from './TopBar.js';
import { UnitList } from './UnitList.js';
import { el } from './dom.js';

// Interfejs dyspozytorski: góra (zegar, budżet, punkty, czas), lewa kolumna (zgłoszenia),
// prawa kolumna (kamery, jednostki), dół (radio, skróty). Rozmawia z grą wyłącznie
// przez EventBus. Szkielet (#topbar, #left, #bottom, #stage, #game) jest w index.html.
export class DispatchHud {
  constructor({ bus, canvas, speeds, maxPreviews }) {
    this.bus = bus;
    const $ = (id) => document.getElementById(id);
    const game = $('game');

    this.topBar = new TopBar({ bus, speeds, parent: $('topbar') });
    this.audioPanel = new AudioPanel({
      bus,
      parent: this.topBar.root,
      voiceAvailable: 'speechSynthesis' in window,
    });
    this.incidentList = new IncidentList({ bus, parent: $('left') });
    this.dispatchPanel = new DispatchPanel({ bus, parent: game });
    this.radioLog = new RadioLog({ bus, parent: $('bottom') });

    this.column = el('aside', 'right-column');
    this.column.setAttribute('aria-label', 'Kamery i jednostki');
    this.backdrop = el('div', 'right-column__backdrop');
    this.column.append(this.backdrop);
    this.cameraPanel = new CameraPreviewPanel({
      canvas,
      parent: this.column,
      slots: maxPreviews,
    });
    this.unitList = new UnitList({ bus, parent: this.column });
    $('stage').append(this.column);
    this.layout = new StageLayout({ canvas, stage: $('stage'), column: this.column, bus });
    this.layout.onChange = () => {
      this.cutHoles();
      this.cameraPanel.layout();
    };
    this.cutHoles();

    this.narrator = new Narrator({ bus });
    this.hotkeys = new Hotkeys({
      bus,
      topBar: this.topBar,
      speeds,
      closeTopmost: () => this.closeTopmost(),
    });
    this.selectedId = null;
    this.onFocus = ({ id }) => (this.selectedId = id);
    this.onMinigame = (on) => document.body.classList.toggle('is-minigame', on);
    this.onStart = () => this.onMinigame(true);
    this.onEnd = () => this.onMinigame(false);
    bus.on('incident:focus', this.onFocus);
    bus.on('minigame:start', this.onStart);
    bus.on('minigame:end', this.onEnd);
  }

  // Tło kolumny jest nieprzezroczyste poza podglądami: tam przebija canvas z kamerami Phasera.
  cutHoles() {
    const col = this.column.getBoundingClientRect();
    const holes = this.cameraPanel.slots.map((s) => {
      const r = s.view.getBoundingClientRect();
      const [x, y, w, h] = [r.left - col.left, r.top - col.top, r.width, r.height].map(Math.round);
      return `M${x} ${y}h${w}v${h}h${-w}Z`;
    });
    const outer = `M0 0h${Math.round(col.width)}v${Math.round(col.height)}h${-Math.round(col.width)}Z`;
    this.backdrop.style.clipPath = `path(evenodd, '${outer} ${holes.join(' ')}')`;
  }

  // Esc: najpierw panel zgłoszenia, potem ostatni podgląd kamery.
  closeTopmost() {
    if (this.selectedId) this.bus.emit('incident:focus', { id: null, source: 'list' });
    else this.cameraPanel.closeLast();
  }

  destroy() {
    this.bus.off('incident:focus', this.onFocus);
    this.bus.off('minigame:start', this.onStart);
    this.bus.off('minigame:end', this.onEnd);
    document.body.classList.remove('is-minigame');
    for (const part of [
      this.hotkeys,
      this.narrator,
      this.layout,
      this.unitList,
      this.cameraPanel,
      this.radioLog,
      this.dispatchPanel,
      this.incidentList,
      this.audioPanel,
      this.topBar,
    ]) {
      part.destroy();
    }
    this.column.remove();
  }
}
