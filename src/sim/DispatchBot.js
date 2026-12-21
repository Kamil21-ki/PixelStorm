// Prosta strategia dyspozytora: do każdego zgłoszenia najbliższa (wg ETA) wolna jednostka
// z brakującej służby, Zielona Fala na wszystkich skrzyżowaniach na trasach, przekaźniki
// tunelu włączone na początku, ostrzeżenie obecnych przy czerwonym czujniku.
// Opóźnienia ludzkie z `skill` (balance.sim.skills): czas na zauważenie zgłoszenia
// (noticeSec), czas na każdą czynność (actionSec) - dyspozytor robi jedną rzecz naraz.
export class DispatchBot {
  constructor(world, skill, rng) {
    Object.assign(this, { world, skill, rng });
    this.relaysDone = false;
    this.sent = 0;
    this.noticeAt = new Map(); // id zgłoszenia -> czas gry, od którego dyspozytor je zauważył
    this.busyUntil = 0;
    // Forma dnia: ten sam gracz bywa szybszy lub wolniejszy (skaluje czasy reakcji w całym przebiegu).
    this.form = 1 + skill.variability * (2 * rng() - 1);
  }

  now() {
    return this.world.incidents.timeSec;
  }

  // Zajmuje dyspozytora na czas czynności.
  spend(sec) {
    this.busyUntil = this.now() + sec * this.form * (0.7 + 0.6 * this.rng());
  }

  async tick() {
    const { world } = this;
    this.activateRelays();
    const incidents = world.incidents
      .active()
      .filter((i) => i.canDispatch)
      .sort((a, b) => b.severity - a.severity || a.createdAtSec - b.createdAtSec);
    for (const inc of incidents) {
      if (!this.noticeAt.has(inc.id)) {
        const seen = Math.max(inc.createdAtSec, this.now());
        // Przy wielu otwartych zgłoszeniach dyspozytor zauważa nowe wolniej (obciążenie).
        const load = 1 + this.skill.loadPenalty * Math.max(0, incidents.length - 1);
        this.noticeAt.set(
          inc.id,
          seen + this.skill.noticeSec * this.form * load * (0.7 + 0.6 * this.rng()),
        );
      }
    }
    for (const inc of incidents) {
      if (this.now() < this.busyUntil) break;
      if (this.now() >= this.noticeAt.get(inc.id)) await this.serve(inc);
    }
    await this.transport();
    if (this.now() >= this.busyUntil) this.greenWave();
    this.warnOccupants();
  }

  activateRelays() {
    const { world } = this;
    if (this.relaysDone || !world.shift.comms) return;
    this.relaysDone = true;
    for (const relay of world.zones.relays ?? []) world.comms.activate(relay.id);
  }

  async serve(inc) {
    const covered = new Set(inc.assignedUnits.map((u) => u.service));
    const missing = inc.knownServices.filter((s) => !covered.has(s));
    if (missing.length === 0) return;
    const options = await this.world.dispatch.getOptions(inc.id);
    for (const service of missing) {
      // Pomyłka: najbliższy wolny wóz bez względu na służbę (błąd początkującego).
      const wrong = this.rng() < this.skill.misdispatchChance;
      const pick = options.find(
        (o) => (wrong || o.service === service) && o.etaSec !== null && !o.blocked,
      );
      if (!pick) continue;
      const res = await this.world.dispatch.dispatch(pick.unitId, inc.id);
      if (res.ok) {
        this.spend(this.skill.actionSec);
        this.sent++;
        options.splice(options.indexOf(pick), 1);
      }
    }
  }

  // Karetki z poszkodowanymi: najlepszy szpital z wolnym miejscem; początkujący bywa pochopny
  // i wybiera po prostu najbliższy (bez względu na specjalizację).
  async transport() {
    const { hospitals } = this.world;
    for (const v of hospitals.loadedUnits()) {
      if (this.now() < this.busyUntil) break;
      const open = (await hospitals.getOptions(v.id)).filter((o) => !o.full && o.etaSec !== null);
      if (open.length === 0) continue;
      const wrong = this.rng() < this.skill.misdispatchChance;
      const pick = wrong ? open.reduce((a, b) => (b.etaSec < a.etaSec ? b : a)) : open[0];
      const res = await hospitals.choose(v.id, pick.hospitalId);
      if (res.ok) this.spend(this.skill.actionSec);
    }
  }

  greenWave() {
    const { greenWave } = this.world;
    const list = greenWave.candidates().sort((a, b) => a.tilesAhead - b.tilesAhead);
    for (const c of list) {
      if (greenWave.activeCount >= greenWave.balance.maxActive) break;
      if (greenWave.activate(c.intersectionId).ok) {
        this.spend(this.skill.actionSec / 2);
        break;
      }
    }
  }

  warnOccupants() {
    const { world } = this;
    for (const inc of world.incidents.active()) {
      const sensor = world.sensors.byIncident(inc.id);
      if (sensor?.state === 'red' && !sensor.warned) world.sensors.warn(inc.id);
    }
  }
}
