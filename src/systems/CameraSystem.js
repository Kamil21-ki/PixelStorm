import { Camera } from '../entities/Camera.js';
import { INCIDENT_STATES, LOCATION_ACCURACY } from '../entities/Incident.js';

// Kamera ze slotu mapy: cameras.json (defaults + wpis slotu) i bonusy ulepszeń.
// bonus: { fovDeg, rangeTiles } (dodawane do wartości bazowych).
export function createCameraForSlot(cameraData, slot, number, bonus = null) {
  const cfg = { ...cameraData.defaults, ...cameraData.slots?.[slot.id] };
  const camera = new Camera({
    id: `cam-${slot.id}`,
    label: `CAM ${String(number).padStart(2, '0')}`,
    slot,
    directionDeg: cfg.directionDeg,
    fovDeg: cfg.fovDeg,
    rangeTiles: cfg.rangeTiles,
  });
  if (bonus && (bonus.fovDeg || bonus.rangeTiles)) camera.upgrade(bonus);
  return camera;
}

// Sieć kamer AI: tworzy kamery ze slotów mapy i cameras.json oraz wykrywa
// zgłoszenia w polu widzenia (lokalizacja dokładna + stan "detected").
// cameraData: data/cameras.json; map: CityMap (cameraSlots, getBuilding).
export class CameraSystem {
  // enabledSlots: id slotów aktywnych na dyżurze (null = wszystkie).
  // bonus: { fovDeg, rangeTiles } z ulepszeń centrum (wszystkie kamery).
  constructor({ cameraData, map, incidents, bus, enabledSlots = null, bonus = null }) {
    this.data = cameraData;
    this.map = map;
    this.incidents = incidents;
    this.bus = bus;
    this.isBlocked = (x, y) => Boolean(map.getBuilding(x, y));
    this.cameras = map.cameraSlots
      .map((slot, i) => ({ slot, number: i + 1 }))
      .filter(({ slot }) => !enabledSlots || enabledSlots.includes(slot.id))
      .map(({ slot, number }) => createCameraForSlot(cameraData, slot, number, bonus));
    this.onCreated = ({ id }) => this.scan(this.incidents.get(id));
    bus.on('incident:created', this.onCreated);
  }

  destroy() {
    this.bus.off('incident:created', this.onCreated);
  }

  get(id) {
    return this.cameras.find((c) => c.id === id) ?? null;
  }

  // Kamera widząca punkt (kafle) albo null.
  cameraSeeing(point) {
    return this.cameras.find((c) => c.sees(point, this.isBlocked)) ?? null;
  }

  // Wykrycie: zgłoszenie "reported" -> "detected"; w innym otwartym stanie
  // z lokalizacją przybliżoną - tylko doprecyzowanie pozycji.
  scan(incident) {
    if (!incident || incident.isClosed) return false;
    const cam = this.cameraSeeing(incident.position);
    if (!cam) return false;
    const previous = incident.state;
    if (previous === INCIDENT_STATES.REPORTED) {
      incident.detect();
      this.incidents.notifyChanged(incident, previous);
      this.bus.emit('incident:detected', { id: incident.id, source: cam.id });
      return true;
    }
    if (incident.accuracy === LOCATION_ACCURACY.APPROXIMATE) {
      incident.pinpoint();
      this.bus.emit('incident:detected', { id: incident.id, source: cam.id });
      return true;
    }
    return false;
  }

  // Podgląd na żywo (otwarty) ujawnia ukryte atrybuty zdarzeń w polu widzenia kamery.
  // openIds: id kamer z otwartym podglądem. -> liczba nowo ujawnionych atrybutów.
  revealThroughPreviews(openIds) {
    let revealed = 0;
    for (const id of openIds) {
      const cam = this.get(id);
      if (!cam) continue;
      for (const inc of this.incidents.active()) {
        if (!cam.sees(inc.position, this.isBlocked)) continue;
        for (const attr of inc.hiddenAttributes) {
          if (this.incidents.revealAttribute(inc.id, attr.id, cam.id)) revealed++;
        }
      }
    }
    return revealed;
  }

  // Po zmianie parametrów kamer (ulepszenie) - ponowne sprawdzenie otwartych zgłoszeń.
  recheck() {
    return this.incidents.active().filter((inc) => this.scan(inc)).length;
  }

  // Pogoda: mnożnik zasięgu wszystkich kamer. Po poprawie widoczności kamery znów wykrywają.
  setRangeMultiplier(multiplier) {
    let changed = false;
    for (const cam of this.cameras) changed = cam.setRangeMultiplier(multiplier) || changed;
    if (changed) this.recheck();
    return changed;
  }

  // Awaria / naprawa zasilania w dzielnicy. -> id kamer, którym zmienił się stan.
  setDistrictPowered(districtId, powered) {
    const changed = this.cameras.filter(
      (cam) => this.districtOf(cam) === districtId && cam.setPowered(powered),
    );
    if (powered && changed.length) this.recheck();
    return changed.map((cam) => cam.id);
  }

  districtOf(cam) {
    return this.map.districtAt?.(cam.tile.x, cam.tile.y)?.id ?? null;
  }

  // Ulepszenie kamery (fov / zasięg) + odświeżenie wykryć.
  upgradeCamera(id, bonus) {
    const cam = this.get(id);
    if (!cam) return false;
    cam.upgrade(bonus);
    this.bus.emit('camera:upgraded', { id, fovDeg: cam.fov, rangeTiles: cam.range });
    this.recheck();
    return true;
  }
}
