import { createSeededRng } from '../core/seededRng.js';
import { ZoneMap } from '../world/zones.js';
import { Pathfinder } from '../world/Pathfinder.js';
import { TrafficModel } from '../world/TrafficModel.js';
import { CameraSystem } from './CameraSystem.js';
import { CommsSystem } from './CommsSystem.js';
import { DispatchSystem } from './DispatchSystem.js';
import { DroneSystem } from './DroneSystem.js';
import { createEndlessGenerator } from './EndlessGenerator.js';
import { EndlessRunner } from './EndlessRunner.js';
import { EscalationSystem } from './EscalationSystem.js';
import { FireSystem } from './FireSystem.js';
import { FleetSystem } from './FleetSystem.js';
import { GreenWaveSystem } from './GreenWaveSystem.js';
import { HazardSystem } from './HazardSystem.js';
import { HospitalSystem } from './HospitalSystem.js';
import { IncidentSystem } from './IncidentSystem.js';
import { LprSystem } from './LprSystem.js';
import { MassEventSystem, massSchedule, planShiftMassEvents } from './MassEvents.js';
import { MinigameManager } from './MinigameManager.js';
import { PowerGrid } from './PowerGrid.js';
import { ScoringSystem } from './ScoringSystem.js';
import { SensorSystem } from './SensorSystem.js';
import { ShiftRunner } from './ShiftRunner.js';
import { SlowMotion } from './SlowMotion.js';
import { WeatherSystem } from './WeatherSystem.js';
import { buildTimeline } from './shiftTimeline.js';
import { applyVehicleEffects } from './Upgrades.js';
import { DebugTools } from './DebugTools.js';
import { Telemetry } from './Telemetry.js';
import { AnalystSystem } from './AnalystSystem.js';

// Wszystkie systemy jednego dyżuru bez renderowania (czysta logika). Używają go
// scena City (która dokłada grafikę) i bot symulacyjny (`npm run sim`), więc
// symulacja gra według tych samych reguł co gra.
// Wejście: data (dataLoader.loadAll), map (CityMap), shift, upgrades (Campaign.effects()),
// cameraSlots (dodatkowe sloty z kampanii), bus, clock, launcher (nakładki minigier).
export function createShiftWorld({
  data,
  map,
  shift,
  upgrades,
  cameraSlots = [],
  bus,
  clock,
  launcher,
}) {
  const { balance } = data;
  const w = { data, map, shift, upgrades, bus, clock };

  // Flota, ruch i Zielona Fala.
  w.pathfinder = new Pathfinder(map, bus);
  w.traffic = new TrafficModel({
    map,
    trafficBalance: balance.traffic,
    reliefFraction: balance.greenWave.congestionRelief,
  });
  w.fleet = new FleetSystem({
    map,
    pathfinder: w.pathfinder,
    vehicleSpecs: applyVehicleEffects(data.vehicles, upgrades),
    dispatchBalance: balance.dispatch,
    resources: balance.resources,
    bus,
    clock,
    traffic: w.traffic,
  });
  w.weatherSystem = new WeatherSystem({ balance: balance.weather, map, bus });
  w.traffic.addModifier(w.weatherSystem);
  w.greenWave = new GreenWaveSystem({ fleet: w.fleet, balance: balance.greenWave, bus, clock });
  w.vehicles = w.fleet.spawnFromDepots(shift.start.units);

  // Zgłoszenia z harmonogramu dyżuru (bez losowego dopływu), ziarno z pliku dyżuru.
  w.timeline = buildTimeline(shift, createSeededRng(shift.seed), balance.shifts.defaultSenders);
  // Zdarzenia masowe: fale zgłoszeń planowane z góry i dołożone do harmonogramu dyżuru.
  const massData = data['mass-events'];
  const massPlans = planShiftMassEvents({
    shift,
    data: massData,
    map,
    templates: data.incidents.templates,
    rng: createSeededRng(shift.seed + 2),
  });
  w.incidents = new IncidentSystem({
    incidentData: data.incidents,
    balance: { ...balance.incidents, randomSpawn: false },
    map,
    bus,
    clock,
    rng: createSeededRng(shift.seed + 1),
    schedule: [...w.timeline.incidents, ...massSchedule(massPlans)],
  });
  // Tryb bez końca / wyzwanie dnia: zgłoszenia z generatora zamiast harmonogramu.
  if (shift.mode) {
    w.incidents.generator = createEndlessGenerator({
      cfg: balance.endless,
      templates: data.incidents.templates,
      candidates: (id) => w.incidents.candidates(id, shift.districts),
      seed: shift.seed,
    });
  }
  w.massEvents = new MassEventSystem({
    plans: massPlans,
    incidents: w.incidents,
    traffic: w.traffic,
    bus,
    announceLeadSec: massData.announceLeadSec,
  });
  w.dispatch = new DispatchSystem({
    fleet: w.fleet,
    incidents: w.incidents,
    pathfinder: w.pathfinder,
    bus,
    targetCandidates: balance.dispatch.targetCandidates,
  });

  // Szpitale (mapa bez szpitali wyłącza transport poszkodowanych).
  w.hospitals = new HospitalSystem({
    hospitals: map.hospitals ?? [],
    fleet: w.fleet,
    incidents: w.incidents,
    pathfinder: w.pathfinder,
    bus,
    clock,
    cfg: balance.hospitals,
  });

  // Kamery AI (zasięg zależy od pogody).
  w.cameraSystem = new CameraSystem({
    cameraData: data.cameras,
    map,
    incidents: w.incidents,
    bus,
    enabledSlots: [...new Set([...shift.start.cameras, ...cameraSlots])],
    bonus: { fovDeg: upgrades.cameraFovDeg, rangeTiles: upgrades.cameraRangeTiles },
  });
  // Drony zwiadowcze (ulepszenie); pogoda skraca im zasięg tak jak kamerom.
  w.drones = new DroneSystem({
    cfg: data.drones,
    map,
    incidents: w.incidents,
    bus,
    clock,
    enabled: upgrades.features.includes('drone'),
  });
  w.applyWeather = () => {
    const multiplier = w.weatherSystem.cameraRangeMultiplier();
    w.cameraSystem.setRangeMultiplier(multiplier);
    w.drones.setRangeMultiplier(multiplier);
  };
  bus.on('weather:changed', w.applyWeather);

  // Pożary, eskalacja, blokady dróg.
  w.fire = new FireSystem({
    map,
    bus,
    clock,
    incidents: w.incidents,
    balance: balance.fire,
    rng: createSeededRng(balance.fire.seed),
  });
  w.escalation = new EscalationSystem({ incidents: w.incidents, bus });
  w.hazards = new HazardSystem({
    incidents: w.incidents,
    pathfinder: w.pathfinder,
    map,
    bus,
    balance: balance.collision,
  });

  w.minigames = new MinigameManager({
    bus,
    incidents: w.incidents,
    fleet: w.fleet,
    fire: w.fire,
    slowMotion: new SlowMotion({ clock, balance }),
    balance,
    launcher,
  });

  // Awarie zasilania, strefy, czujniki, łączność i LPR.
  w.power = new PowerGrid({
    map,
    incidents: w.incidents,
    bus,
    cfg: balance.power,
    outages: w.timeline.outages,
    lights: w.traffic.lights,
    cameras: w.cameraSystem,
    pathfinder: w.pathfinder,
    fleet: w.fleet,
  });
  w.greenWave.power = w.power;
  w.zones = new ZoneMap(data.zones);
  w.comms = new CommsSystem({
    zones: w.zones,
    incidents: w.incidents,
    bus,
    cfg: balance.comms,
    fleet: w.fleet,
    relays: { available: shift.comms?.relaysAvailable, active: shift.comms?.active },
  });
  // Tunel odcina łączność tylko w dyżurach, które to zapowiadają (sekcja "comms").
  if (shift.comms) w.fleet.comms = w.comms;
  w.sensors = new SensorSystem({
    zones: w.zones,
    incidents: w.incidents,
    bus,
    cfg: balance.sensors,
    events: w.timeline.sensorEvents,
  });
  w.lpr = new LprSystem({
    incidents: w.incidents,
    bus,
    cfg: balance.lpr,
    cameras: w.cameraSystem,
    findRoute: async (from, to) => (await w.pathfinder.findPath(from, to))?.path ?? null,
    vehicles: shift.lpr?.vehicles ?? [],
    enabled: upgrades.features.includes('lpr'),
  });
  w.traffic.addModifier(w.power);

  w.scoring = new ScoringSystem({
    incidents: w.incidents,
    bus,
    cfg: balance.scoring,
    transport: w.hospitals.enabled,
  });
  w.debug = new DebugTools({ world: w, cfg: balance.debug });
  w.telemetry = new Telemetry({
    bus,
    cfg: balance.telemetry,
    shiftId: shift.id,
    now: () => w.incidents.timeSec,
    isDebug: () => w.debug.used,
  });
  // Analityk AI (symulacja): ranking ryzyka i patrole prewencyjne. Po telemetrii, bo czyta historię.
  w.analyst = new AnalystSystem({
    map,
    incidents: w.incidents,
    fleet: w.fleet,
    pathfinder: w.pathfinder,
    weather: w.weatherSystem,
    sensors: w.sensors,
    telemetry: w.telemetry,
    comms: w.comms,
    bus,
    cfg: balance.riskModel,
    seed: shift.seed + 3,
    startHour: shift.startHour ?? balance.riskModel.defaultStartHour,
    accuracyPct: upgrades.analystAccuracyPct ?? 0,
    districtIds: shift.districts,
  });
  // Po dyżurze telemetria jest gotowa do zapisu (Electron, pobranie w przeglądarce, sim).
  // Wynik dyżuru dostaje punkty zgłoszeń (mapa cieplna) przed ekranem podsumowania.
  w.onShiftEnded = (result) => {
    w.telemetry.syncFrom(w.incidents.incidents);
    if (result) result.incidentPoints = w.telemetry.points();
    bus.emit('telemetry:ready', { shiftId: shift.id, csv: w.telemetry.csv() });
  };
  bus.on('shift:ended', w.onShiftEnded);
  const runnerDeps = {
    shift,
    incidents: w.incidents,
    bus,
    scoring: w.scoring,
    isDebug: () => w.debug.used,
  };
  w.shiftRunner = shift.mode
    ? new EndlessRunner({ ...runnerDeps, cfg: balance.endless })
    : new ShiftRunner({
        ...runnerDeps,
        timeline: w.timeline,
        cfg: balance.shifts,
        power: w.power,
        pending: [w.sensors, w.lpr],
        hospitals: w.hospitals,
      });

  // Jedna klatka logiki; kolejność jak w grze. rawDeltaMs: surowa delta (skala czasu w zegarze).
  // Przy przyspieszonym czasie klatka dzieli się na kroki do balance.sim.maxStepMs,
  // żeby ruch wozów i timery działały tak samo jak przy 1x (deterministycznie).
  w.update = (rawDeltaMs) => {
    w.minigames.update(rawDeltaMs);
    const scaledMs = clock.delta(rawDeltaMs);
    const steps = Math.max(1, Math.ceil(scaledMs / balance.sim.maxStepMs));
    const stepMs = rawDeltaMs / steps;
    for (let i = 0; i < steps && !w.shiftRunner.ended; i++) w.step(stepMs);
  };

  w.step = (stepMs) => {
    w.fleet.update(stepMs);
    w.hospitals.update(stepMs);
    w.greenWave.update(stepMs);
    w.incidents.update(stepMs);
    w.drones.update(stepMs);
    w.massEvents.update();
    w.power.update();
    w.comms.update();
    w.sensors.update();
    w.lpr.update();
    w.analyst.update();
    if (!w.minigames.isActive) w.shiftRunner.update();
    w.escalation.update();
    w.fire.update(stepMs);
  };

  w.start = () => w.shiftRunner.start();

  w.destroy = () => {
    bus.off('weather:changed', w.applyWeather);
    bus.off('shift:ended', w.onShiftEnded);
    w.telemetry.destroy();
    w.analyst.destroy();
    w.shiftRunner.destroy();
    w.power.destroy();
    w.sensors.destroy();
    w.weatherSystem.destroy();
    w.scoring.destroy();
    w.minigames.destroy();
    w.cameraSystem.destroy();
    w.fire.destroy();
    w.hazards.destroy();
    w.dispatch.destroy();
    w.hospitals.destroy();
    w.fleet.destroy();
  };
  return w;
}
