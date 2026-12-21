// Panel narzędzi balansu (F8): czas, god-mode, wymuszanie zdarzeń, telemetria, FPS.
// Logika w DebugTools; tu tylko przyciski i podgląd. Czysty DOM, style w theme.css.
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export class BalanceDebugPanel {
  // tools: DebugTools; world: ShiftWorld; getFps(): number; getSelectedIncidentId(): id | null;
  // download(name, text): zapis pliku CSV.
  constructor({ tools, world, getFps, getSelectedIncidentId, download, parent }) {
    Object.assign(this, { tools, world, getFps, getSelectedIncidentId, download });
    this.root = el('div', 'balance-debug');
    this.root.hidden = true;
    this.root.append(el('div', 'balance-debug__title', 'Narzędzia balansu (F8)'));
    this.status = el('div', 'balance-debug__status');
    this.root.append(this.status);

    this.root.append(this.row('Czas', this.speedButtons()));
    this.godButton = this.button('God-mode: wył.', () => tools.setGodMode(!tools.godMode));
    this.root.append(this.row('Tryb', [this.godButton]));
    this.root.append(this.row('Zgłoszenie', this.incidentControls()));
    const sensors = this.sensorControls();
    if (sensors.length) this.root.append(this.row('Czujniki', sensors));
    this.root.append(this.row('Pogoda', this.weatherButtons()));
    this.root.append(
      this.row('Dyżur', [
        this.button('Zakończ dyżur', () => tools.endShift()),
        this.button('Telemetria CSV', () => this.downloadTelemetry()),
      ]),
    );
    this.note = el(
      'div',
      'balance-debug__note',
      'Dyżur z użyciem tych narzędzi nie zapisuje wyniku do kampanii.',
    );
    this.root.append(this.note);
    parent.append(this.root);
    this.timer = 0;
  }

  button(label, onClick) {
    const b = el('button', null, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  row(label, nodes) {
    const r = el('div', 'balance-debug__row');
    r.append(el('span', 'balance-debug__label', label), ...nodes);
    return r;
  }

  speedButtons() {
    return this.tools.cfg.timeSpeeds.map((s) => this.button(`${s}x`, () => this.tools.setSpeed(s)));
  }

  incidentControls() {
    const templates = Object.entries(this.world.data.incidents.templates);
    const select = el('select');
    for (const [id, t] of templates) select.append(new Option(`${t.name} (${id})`, id));
    return [
      select,
      this.button('Wymuś', () => this.tools.forceIncident(select.value)),
      this.button('Eskaluj wybrane', () => {
        const id = this.getSelectedIncidentId();
        if (id) this.tools.forceEscalation(id);
      }),
    ];
  }

  sensorControls() {
    const ids = this.world.shift.sensorEvents ? [...this.world.sensors.sensors.keys()] : [];
    if (ids.length === 0) return [];
    const select = el('select');
    for (const id of ids) select.append(new Option(id, id));
    return [
      select,
      this.button('Żółty', () => this.tools.forceSensor(select.value, 'yellow')),
      this.button('Czerwony', () => this.tools.forceSensor(select.value, 'red')),
    ];
  }

  weatherButtons() {
    return Object.keys(this.tools.cfg.weatherPresets).map((p) =>
      this.button(p, () => this.tools.forceWeather(p)),
    );
  }

  downloadTelemetry() {
    const { shift, telemetry } = this.world;
    telemetry.syncFrom(this.world.incidents.incidents);
    const csv = telemetry.csv();
    this.download(`${shift.id}_incidents.csv`, csv.incidents);
    this.download(`${shift.id}_minigames.csv`, csv.minigames);
  }

  toggle() {
    this.root.hidden = !this.root.hidden;
    if (!this.root.hidden) this.refresh();
  }

  // Wywoływane co klatkę; odświeża co `panelRefreshMs`.
  update(deltaMs) {
    if (this.root.hidden) return;
    this.timer += deltaMs;
    if (this.timer < this.tools.cfg.panelRefreshMs) return;
    this.timer = 0;
    this.refresh();
  }

  refresh() {
    const { tools, world } = this;
    const st = tools.state;
    this.godButton.textContent = `God-mode: ${st.godMode ? 'WŁ.' : 'wył.'}`;
    this.status.textContent =
      `t = ${world.incidents.timeSec.toFixed(0)} s, x${st.timeScale}, ` +
      `aktywne: ${world.incidents.active().length}, FPS: ${this.getFps().toFixed(0)}` +
      (st.used ? ' [wynik nie zostanie zapisany]' : '');
  }

  destroy() {
    this.root.remove();
  }
}
