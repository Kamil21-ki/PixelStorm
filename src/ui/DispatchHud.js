import { AnalystPanel } from './AnalystPanel.js';
import { CameraPreviewPanel } from './CameraPreviewPanel.js';
import { DispatchPanel } from './DispatchPanel.js';
import { Hotkeys } from './Hotkeys.js';
import { HospitalPanel } from './HospitalPanel.js';
import { IncidentList } from './IncidentList.js';
import { MassEventBanner } from './MassEventBanner.js';
import { Narrator } from './Narrator.js';
import { RadioLog } from './RadioLog.js';
import { StageLayout } from './StageLayout.js';
import { TopBar } from './TopBar.js';
import { UnitList } from './UnitList.js';
import { button, el, uiZoom } from './dom.js';

// Interfejs dyspozytorski: góra (zegar, budżet, punkty, czas), lewa kolumna (zgłoszenia),
// prawa kolumna (kamery, szpitale, jednostki), dół (radio, skróty). Rozmawia z grą wyłącznie
// przez EventBus. Szkielet (#topbar, #left, #bottom, #stage, #game) jest w index.html.
export class DispatchHud {
  constructor({ bus, canvas, speeds, settings, maxPreviews }) {
    this.bus = bus;
    const $ = (id) => document.getElementById(id);
    const game = $('game');

    this.topBar = new TopBar({ bus, speeds, parent: $('topbar') });
    this.settingsBtn = button('⚙ Ustawienia', 'btn btn--settings', () =>
      bus.emit('settings:open', { opener: this.settingsBtn }),
    );
    this.settingsBtn.title = 'Dźwięk, obraz, dostępność i skróty klawiszowe';
    this.topBar.root.append(this.settingsBtn);
    this.massBanner = new MassEventBanner({ bus, parent: $('left') });
    this.incidentList = new IncidentList({ bus, parent: $('left') });
    this.dispatchPanel = new DispatchPanel({ bus, parent: game });
    this.radioLog = new RadioLog({ bus, parent: $('bottom'), settings });

    this.column = el('aside', 'right-column');
    this.column.setAttribute('aria-label', 'Kamery, szpitale i jednostki');
    this.backdrop = el('div', 'right-column__backdrop');
    this.column.append(this.backdrop);
    this.cameraPanel = new CameraPreviewPanel({
      canvas,
      parent: this.column,
      slots: maxPreviews,
    });
    this.analystPanel = new AnalystPanel({ bus, parent: this.column });
    this.hospitalPanel = new HospitalPanel({ bus, parent: this.column });
    this.unitList = new UnitList({ bus, parent: this.column });
    $('stage').append(this.column);
    this.layout = new StageLayout({ canvas, stage: $('stage'), column: this.column, bus });
    this.onSettings = () => this.layout.update();
    bus.on('settings:changed', this.onSettings);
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
      settings,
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
    const z = uiZoom();
    const holes = this.cameraPanel.slots.map((s) => {
      const r = s.view.getBoundingClientRect();
      const [x, y, w, h] = [r.left - col.left, r.top - col.top, r.width, r.height].map((v) =>
        Math.round(v / z),
      );
      return `M${x} ${y}h${w}v${h}h${-w}Z`;
    });
    const [cw, ch] = [Math.round(col.width / z), Math.round(col.height / z)];
    const outer = `M0 0h${cw}v${ch}h${-cw}Z`;
    this.backdrop.style.clipPath = `path(evenodd, '${outer} ${holes.join(' ')}')`;
  }

  // Esc: najpierw panel zgłoszenia, potem ostatni podgląd kamery.
  closeTopmost() {
    if (this.selectedId) this.bus.emit('incident:focus', { id: null, source: 'list' });
    else this.cameraPanel.closeLast();
  }

  destroy() {
    this.bus.off('incident:focus', this.onFocus);
    this.bus.off('settings:changed', this.onSettings);
    this.bus.off('minigame:start', this.onStart);
    this.bus.off('minigame:end', this.onEnd);
    document.body.classList.remove('is-minigame');
    for (const part of [
      this.hotkeys,
      this.narrator,
      this.layout,
      this.unitList,
      this.hospitalPanel,
      this.cameraPanel,
      this.radioLog,
      this.massBanner,
      this.dispatchPanel,
      this.incidentList,
      this.topBar,
    ]) {
      part.destroy();
    }
    this.settingsBtn.remove();
    this.column.remove();
  }
}
