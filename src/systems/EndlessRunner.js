// Przebieg trybu bez końca: liczy straty i kończy grę po przekroczeniu progu (czysta logika).
// Interfejs jak ShiftRunner (start, update, finish, ended, result). cfg: balance.endless.
export class EndlessRunner {
  constructor({ shift, incidents, bus, cfg, scoring = null, isDebug = () => false }) {
    Object.assign(this, { shift, incidents, bus, cfg, scoring, isDebug });
    this.ended = false;
    this.result = null;
    this.lastStatus = '';
  }

  destroy() {}

  start() {
    const { shift } = this;
    this.bus.emit('shift:started', {
      shiftId: shift.id,
      name: shift.name,
      durationSec: null,
      budget: shift.start.budget,
      mode: shift.mode.type,
    });
    this.publish();
  }

  // Straty: przepadłe zgłoszenia (wg powagi) i zniszczona infrastruktura.
  losses() {
    const { perFailedSeverity, perInfrastructure } = this.cfg.loss;
    const sum = this.incidents.incidents.reduce(
      (total, i) =>
        total +
        (i.state === 'failed' ? perFailedSeverity * i.severity : 0) +
        perInfrastructure * i.infrastructureLoss,
      0,
    );
    return Math.round(sum);
  }

  // Uratowane osoby: z minigier i dowiezione do szpitali.
  peopleSaved() {
    return this.incidents.incidents.reduce(
      (total, i) =>
        total + i.peopleSaved + (i.patients?.deliveries.reduce((n, d) => n + d.count, 0) ?? 0),
      0,
    );
  }

  publish() {
    const status = {
      losses: this.losses(),
      limit: this.cfg.loss.limit,
      peopleSaved: this.peopleSaved(),
    };
    const key = JSON.stringify(status);
    if (key === this.lastStatus) return;
    this.lastStatus = key;
    this.bus.emit('endless:status', status);
  }

  update() {
    if (this.ended) return;
    this.publish();
    if (this.losses() >= this.cfg.loss.limit) this.finish();
  }

  finish() {
    this.ended = true;
    this.result = {
      shiftId: this.shift.id,
      mode: this.shift.mode.type,
      date: this.shift.mode.date,
      timeSec: Math.floor(this.incidents.timeSec),
      elapsedSec: this.incidents.timeSec,
      peopleSaved: this.peopleSaved(),
      losses: this.losses(),
      score: this.scoring?.report().score ?? 0,
      debug: this.isDebug(), // z narzędziami balansu: bez wpisu do tabeli
    };
    this.bus.emit('shift:ended', this.result);
  }
}
