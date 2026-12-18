import { describe, expect, it } from 'vitest';
import {
  AXES,
  LIGHT,
  TrafficLight,
  TrafficLights,
  axisOfStep,
} from '../src/world/TrafficLights.js';

const CYCLE = { greenSec: 8, yellowSec: 2, offsetStepSec: 0 };
const lightAt = (light, axis, t) => {
  const l = new TrafficLight(1, CYCLE);
  l.update(t);
  return l.lightFor(axis);
};

describe('TrafficLight - maszyna stanów', () => {
  it('przechodzi przez zielone A, żółte A, zielone B, żółte B', () => {
    const expected = [
      [0, LIGHT.GREEN, LIGHT.RED],
      [7.9, LIGHT.GREEN, LIGHT.RED],
      [8.1, LIGHT.YELLOW, LIGHT.RED],
      [10.1, LIGHT.RED, LIGHT.GREEN],
      [18.1, LIGHT.RED, LIGHT.YELLOW],
      [20.1, LIGHT.GREEN, LIGHT.RED],
    ];
    for (const [t, a, b] of expected) {
      expect([t, lightAt(null, AXES.A, t), lightAt(null, AXES.B, t)]).toEqual([t, a, b]);
    }
  });

  it('nigdy nie daje zielonego obu osiom naraz', () => {
    const l = new TrafficLight(1, CYCLE);
    for (let i = 0; i < 400; i++) {
      l.update(0.25);
      expect(l.canEnter(AXES.A) && l.canEnter(AXES.B)).toBe(false);
    }
  });

  it('offset przesuwa fazę skrzyżowania', () => {
    const l = new TrafficLight(1, CYCLE, 10.1);
    expect(l.lightFor(AXES.B)).toBe(LIGHT.GREEN);
  });

  it('waitFor przewiduje dokładnie, kiedy zrobi się zielone', () => {
    const l = new TrafficLight(1, CYCLE);
    l.update(12); // oś A czerwona, zielone wraca po 20 s od startu cyklu
    const wait = l.waitFor(AXES.A);
    expect(wait).toBeCloseTo(8);
    l.update(wait - 0.05);
    expect(l.canEnter(AXES.A)).toBe(false);
    l.update(0.1);
    expect(l.canEnter(AXES.A)).toBe(true);
    expect(l.waitFor(AXES.A)).toBe(0);
  });

  it('waitFor dla późniejszego przyjazdu uwzględnia zmianę faz', () => {
    const l = new TrafficLight(1, CYCLE);
    expect(l.waitFor(AXES.A, 0)).toBe(0);
    expect(l.waitFor(AXES.A, 9)).toBeCloseTo(11); // czerwone 9 s -> zielone w 20 s
  });

  it('forceGreen: zielone od razu, poprzeczna czerwona, potem żółte i powrót do cyklu', () => {
    const l = new TrafficLight(1, CYCLE);
    l.update(12); // B zielone
    expect(l.lightFor(AXES.A)).toBe(LIGHT.RED);
    l.forceGreen(AXES.A, 5);
    expect(l.lightFor(AXES.A)).toBe(LIGHT.GREEN);
    expect(l.lightFor(AXES.B)).toBe(LIGHT.RED);
    l.update(4.9);
    expect(l.lightFor(AXES.A)).toBe(LIGHT.GREEN);
    l.update(0.2);
    expect(l.lightFor(AXES.A)).toBe(LIGHT.YELLOW);
    expect(l.lightFor(AXES.B)).toBe(LIGHT.RED);
    l.update(2);
    expect(l.forcedAxis).toBeNull();
    // cykl trwał w tle: 19,1 s od startu = żółte B, potem zielone A
    expect(l.lightFor(AXES.B)).toBe(LIGHT.YELLOW);
    l.update(1);
    expect(l.lightFor(AXES.A)).toBe(LIGHT.GREEN);
  });

  it('release kończy wymuszenie wcześniej', () => {
    const l = new TrafficLight(1, CYCLE);
    l.update(12);
    l.forceGreen(AXES.A, 20);
    l.release();
    expect(l.lightFor(AXES.A)).toBe(LIGHT.YELLOW);
  });
});

describe('TrafficLights', () => {
  const lights = new TrafficLights([{ id: 4, tile: { x: 3, y: 1 } }], CYCLE);
  it('wjazd pionowy i poziomy na skrzyżowanie zależy od osi', () => {
    expect(axisOfStep({ x: 2, y: 1 }, { x: 3, y: 1 })).toBe(AXES.A);
    expect(axisOfStep({ x: 3, y: 0 }, { x: 3, y: 1 })).toBe(AXES.B);
    expect(lights.canEnter({ x: 2, y: 1 }, { x: 3, y: 1 })).toBe(true); // 4 * 0 offset = A zielone
    expect(lights.canEnter({ x: 3, y: 0 }, { x: 3, y: 1 })).toBe(false);
  });

  it('kafle bez skrzyżowania są zawsze przejezdne', () => {
    expect(lights.canEnter({ x: 0, y: 0 }, { x: 1, y: 0 })).toBe(true);
  });
});
