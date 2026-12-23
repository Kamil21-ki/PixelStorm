import { MinigameRun, validateDuration } from '../minigames/MinigameRun.js';
import { applyMinigameEffects } from './MinigameEffects.js';
import { minigameMultiplier, scaleOutcome } from './ResourceLogic.js';

// Uruchamia minigry po unit:arrived, zbiera wynik, stosuje effects do zgłoszenia.
// Czysta logika: scenę-nakładkę otwiera `launcher` ({ open(type, params), close(type) }).
// balance: pełne balance.json (używa minigames, minigameDurationSec).
// slowMotion: SlowMotion; fire: FireSystem (opcjonalnie).
export class MinigameManager {
  constructor({ bus, incidents, fleet, fire = null, slowMotion, balance, launcher }) {
    this.bus = bus;
    this.incidents = incidents;
    this.fleet = fleet;
    this.fire = fire;
    this.slowMotion = slowMotion;
    this.config = balance.minigames;
    this.limits = balance.minigameDurationSec;
    this.resourcesCfg = balance.resources ?? null;
    this.launcher = launcher;
    this.active = null; // { type, incidentId, unitId, run }
    this.queue = []; // oczekujące przyjazdy: { unitId, incidentId }
    // Ustawiany przez ReplayDriver: wejście gracza trafia do kolejki rozkazów zamiast działać od razu.
    this.sink = null;

    this.onArrived = ({ unitId, incidentId }) => this.handleArrival(unitId, incidentId);
    this.onRequest = ({ type, incidentId }) => {
      if (this.sink) this.sink({ type: 'minigameRequest', minigame: type, incidentId });
      else this.handleRequest(type, incidentId);
    };
    bus.on('unit:arrived', this.onArrived);
    bus.on('minigame:request', this.onRequest);
    // Do końca minigry zgłoszenie nie może się zamknąć "po czasie na miejscu".
    incidents.addResolveGuard((inc) => !this.isBusyWith(inc.id));
  }

  destroy() {
    this.bus.off('unit:arrived', this.onArrived);
    this.bus.off('minigame:request', this.onRequest);
    if (this.active) this.launcher.close(this.active.type);
    this.active = null;
    this.queue = [];
    this.slowMotion.reset();
  }

  get isActive() {
    return this.active !== null;
  }

  isBusyWith(incidentId) {
    return (
      this.active?.incidentId === incidentId || this.queue.some((q) => q.incidentId === incidentId)
    );
  }

  // Pierwsza minigra z autoLaunch pasująca do służby jednostki i typu zgłoszenia.
  selectType(service, incidentType) {
    for (const [type, cfg] of Object.entries(this.config.types)) {
      if (
        cfg.autoLaunch &&
        cfg.services.includes(service) &&
        cfg.incidentTypes.includes(incidentType)
      ) {
        return type;
      }
    }
    return null;
  }

  handleArrival(unitId, incidentId) {
    const incident = incidentId ? this.incidents.get(incidentId) : null;
    const unit = this.fleet.get(unitId);
    if (!incident || !unit || incident.isClosed) return;
    if (!this.selectType(unit.service, incident.type)) return;
    this.queue.push({ unitId, incidentId });
    this.startNext();
  }

  // Minigra na żądanie gracza (np. skaner wideo AI z panelu zgłoszenia), bez wozu na miejscu.
  handleRequest(type, incidentId) {
    const incident = this.incidents.get(incidentId);
    if (!incident || incident.isClosed || !this.config.types[type] || this.active) return null;
    if (type === 'videoscan') incident.scanned = true;
    return this.start({ type, incidentId });
  }

  startNext() {
    while (!this.active && this.queue.length > 0) {
      // type: wymuszony typ (minigra na żądanie przywrócona z zapisu dyżuru, bez wozu).
      const { unitId, incidentId, type: forced = null } = this.queue.shift();
      const incident = this.incidents.get(incidentId);
      const unit = unitId ? this.fleet.get(unitId) : null;
      if (!incident || incident.isClosed || (unitId && !unit)) continue;
      const type = forced ?? (unit ? this.selectType(unit.service, incident.type) : null);
      if (type) this.start({ type, incidentId, unitId });
    }
  }

  // Start wprost (także z panelu debug, z fałszywymi parametrami). -> sesja albo null.
  start({ type, incidentId = null, unitId = null, extra = {} }) {
    const cfg = this.config.types[type];
    if (!cfg) throw new Error(`MinigameManager: nieznana minigra "${type}"`);
    if (this.active) return null;
    const durationSec = validateDuration(type, cfg.durationSec, this.limits);
    const run = new MinigameRun({
      type,
      incidentId,
      durationSec,
      penalties: this.config.penalties,
    });
    this.active = { type, incidentId, unitId, run };
    this.slowMotion.enter();
    this.bus.emit('minigame:start', { type, incidentId, unitId, durationSec });
    this.launcher.open(type, {
      type,
      incidentId,
      unitId,
      durationSec,
      extra: { ...this.buildContext(incidentId), ...extra },
      dimAlpha: this.config.dimAlpha,
      control: {
        run,
        tick: (rawDeltaMs) => this.tick(rawDeltaMs),
        complete: (result) => this.complete(result),
        abort: () => this.abort(),
      },
    });
    return this.active;
  }

  // Dane zgłoszenia i pożaru dla minigry (puste przy starcie z panelu debug bez zgłoszenia).
  buildContext(incidentId) {
    const incident = incidentId ? this.incidents.get(incidentId) : null;
    if (!incident) return {};
    return {
      incident: {
        id: incident.id,
        type: incident.type,
        severity: incident.severity,
        templateId: incident.templateId,
        knownServices: incident.knownServices,
        // Ukryte atrybuty to materiał do generowania sceny skanera; nie są pokazywane graczowi.
        hiddenAttributes: incident.hiddenAttributes.map(({ id, name, addsService }) => ({
          id,
          name,
          addsService,
        })),
      },
      template: this.incidents.templates?.[incident.templateId] ?? null,
      fireTiles: this.fire ? this.fire.tilesOf(incident.id) : [],
    };
  }

  // Skala czasu: ruch tweenu zależy od surowej delty klatki.
  update(rawDeltaMs) {
    this.slowMotion.update(rawDeltaMs);
  }

  // Timer minigry (czas rzeczywisty). -> wynik, gdy czas minął, inaczej null.
  tick(rawDeltaMs) {
    if (!this.active) return null;
    const outcome = this.active.run.tick(rawDeltaMs);
    return outcome ? this.settle(outcome) : null;
  }

  // result: { success, score?, effects? }. -> pełny wynik albo null (brak aktywnej minigry).
  complete(result) {
    if (!this.active) return null;
    const outcome = this.active.run.complete(result);
    return outcome ? this.settle(outcome) : null;
  }

  // Esc: porażka z karą.
  abort() {
    if (!this.active) return null;
    const outcome = this.active.run.abort();
    return outcome ? this.settle(outcome) : null;
  }

  // Z kolejką rozkazów skutki zapisuje i nakłada dopiero następny krok symulacji.
  settle(outcome) {
    if (!this.sink) return this.finalize(outcome);
    this.sink({ type: 'minigameResult', outcome });
    return outcome;
  }

  finalize(rawOutcome) {
    if (!this.active) return null;
    const { type, unitId } = this.active;
    // Zmęczona załoga pogarsza wynik i skutki akcji (mnożnik z balance.resources).
    const unit = unitId ? this.fleet.get(unitId) : null;
    const outcome =
      unit && this.resourcesCfg && Number.isFinite(unit.fatigue)
        ? scaleOutcome(rawOutcome, minigameMultiplier(unit.fatigue, this.resourcesCfg))
        : rawOutcome;
    this.active = null;
    this.slowMotion.exit();
    const applied = applyMinigameEffects({
      effects: outcome.effects,
      success: outcome.success,
      incident: this.incidents.get(outcome.incidentId),
      incidents: this.incidents,
      fire: this.fire,
      source: type,
    });
    const result = { ...outcome, applied };
    this.bus.emit('minigame:end', {
      type,
      incidentId: outcome.incidentId,
      unitId,
      result,
      score: outcome.score,
    });
    this.startNext();
    return result;
  }
}
