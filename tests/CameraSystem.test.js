import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { Camera } from '../src/entities/Camera.js';
import { CameraSystem } from '../src/systems/CameraSystem.js';
import { Incident } from '../src/entities/Incident.js';
import { read } from './support/incidentSetup.js';

const cameraData = read('../../data/cameras.json');
const incidentTemplates = read('../../data/incidents.json').templates;

// Kamera w (5, 5) patrzy na wschód; budynek w (9, 5).
function setup({ slots = [{ id: 1, tile: { x: 5, y: 5 } }], data = cameraData } = {}) {
  const bus = new EventEmitter();
  const events = [];
  const emit = bus.emit.bind(bus);
  bus.emit = (name, payload) => (events.push([name, payload]), emit(name, payload));
  const list = [];
  const incidents = {
    get: (id) => list.find((i) => i.id === id),
    active: () => list.filter((i) => !i.isClosed),
    notifyChanged: (inc, previous) =>
      inc.state !== previous && bus.emit('incident:updated', { id: inc.id, state: inc.state }),
  };
  const map = { cameraSlots: slots, getBuilding: (x, y) => (x === 9 && y === 5 ? {} : null) };
  const system = new CameraSystem({ cameraData: data, map, incidents, bus });
  const add = (templateId, position) => {
    const inc = Incident.fromTemplate({
      id: `inc-${list.length + 1}`,
      templateId,
      template: incidentTemplates[templateId],
      position,
      nowSec: 0,
      rng: () => 0.5,
      bounds: { width: 40, height: 30 },
    });
    list.push(inc);
    bus.emit('incident:created', { id: inc.id });
    return inc;
  };
  return { system, add, events, bus };
}

const east = { ...cameraData, defaults: { ...cameraData.defaults, directionDeg: 0 } };

describe('Camera', () => {
  it('fov i range pochodzą z konfiguracji i rosną po ulepszeniu', () => {
    const cam = new Camera({
      id: 'c',
      label: 'CAM 01',
      slot: { id: 1, tile: { x: 1, y: 2 } },
      directionDeg: 0,
      fovDeg: 80,
      rangeTiles: 7,
    });
    expect(cam.position).toEqual({ x: 1, y: 2 });
    expect([cam.fov, cam.range]).toEqual([80, 7]);
    cam.upgrade({ fovDeg: 20, rangeTiles: 3 });
    expect([cam.fov, cam.range, cam.version]).toEqual([100, 10, 1]);
  });
});

describe('CameraSystem', () => {
  it('tworzy kamery ze slotów mapy z danymi z cameras.json', () => {
    const { system } = setup({
      slots: [
        { id: 6, tile: { x: 10, y: 13 } },
        { id: 7, tile: { x: 22, y: 13 } },
      ],
    });
    expect(system.cameras.map((c) => c.label)).toEqual(['CAM 01', 'CAM 02']);
    expect(system.cameras[0].directionDeg).toBe(cameraData.slots['6'].directionDeg);
    expect(system.cameras[1].range).toBe(cameraData.slots['7'].rangeTiles);
    expect(system.cameras[0].fov).toBe(cameraData.defaults.fovDeg);
  });

  it('zgłoszenie w stożku: lokalizacja dokładna, stan detected, zdarzenie', () => {
    const { add, events } = setup({ data: east });
    const inc = add('apartmentFire', { x: 8, y: 5 }); // szablon approximate
    expect(inc.state).toBe('detected');
    expect(inc.accuracy).toBe('exact');
    expect(inc.knownPosition).toEqual({ x: 8, y: 5 });
    expect(events).toContainEqual(['incident:detected', { id: inc.id, source: 'cam-1' }]);
    expect(events).toContainEqual(['incident:updated', { id: inc.id, state: 'detected' }]);
  });

  it('zgłoszenie poza stożkiem zostaje przybliżone', () => {
    const { add } = setup({ data: east });
    const inc = add('apartmentFire', { x: 1, y: 5 }); // za plecami
    expect(inc.state).toBe('reported');
    expect(inc.accuracy).toBe('approximate');
    expect(inc.radiusTiles).toBeGreaterThan(0);
  });

  it('budynek przesłania zgłoszenie za nim', () => {
    const { add } = setup({ data: east });
    expect(add('apartmentFire', { x: 11, y: 5 }).state).toBe('reported');
  });

  it('ulepszenie zasięgu wykrywa wcześniej niewidoczne zgłoszenie', () => {
    const { system, add } = setup({
      data: { ...east, defaults: { ...east.defaults, rangeTiles: 2 } },
    });
    const inc = add('apartmentFire', { x: 7, y: 6 });
    expect(inc.state).toBe('reported');
    system.upgradeCamera('cam-1', { rangeTiles: 3 });
    expect(inc.state).toBe('detected');
  });

  it('wysłane zgłoszenie w stożku tylko dostaje dokładną pozycję', () => {
    const { system, add } = setup({
      data: { ...east, defaults: { ...east.defaults, rangeTiles: 1 } },
    });
    const inc = add('apartmentFire', { x: 7, y: 5 });
    inc.assignUnit('fireTruck-1', 'fire');
    system.upgradeCamera('cam-1', { rangeTiles: 6 });
    expect(inc.state).toBe('dispatched');
    expect(inc.accuracy).toBe('exact');
  });
});
