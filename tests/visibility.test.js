import { describe, expect, it } from 'vitest';
import {
  angleDiffDeg,
  castRay,
  hasLineOfSight,
  isPointInCameraView,
  visibilityPolygon,
} from '../src/world/visibility.js';

// Kamera w (5, 5) patrzy na wschód: fov 90°, zasięg 6.
const cam = { position: { x: 5, y: 5 }, directionDeg: 0, fov: 90, range: 6 };
const open = () => false;

describe('isPointInCameraView', () => {
  it('punkt przed kamerą jest widoczny', () => {
    expect(isPointInCameraView(cam, { x: 9, y: 5 })).toBe(true);
  });

  it('granica zasięgu: równo 6 kafli tak, dalej nie', () => {
    expect(isPointInCameraView(cam, { x: 11, y: 5 })).toBe(true);
    expect(isPointInCameraView(cam, { x: 11.01, y: 5 })).toBe(false);
  });

  it('granica stożka: ±45° tak, powyżej nie', () => {
    expect(isPointInCameraView(cam, { x: 8, y: 8 })).toBe(true); // dokładnie 45°
    expect(isPointInCameraView(cam, { x: 8, y: 2 })).toBe(true); // -45°
    expect(isPointInCameraView(cam, { x: 7, y: 8 })).toBe(false); // ~56°
  });

  it('punkt za plecami kamery jest poza stożkiem', () => {
    expect(isPointInCameraView(cam, { x: 2, y: 5 })).toBe(false);
  });

  it('własny kafel kamery jest widoczny', () => {
    expect(isPointInCameraView(cam, { x: 5, y: 5 })).toBe(true);
  });

  it('kierunek przez zawinięcie kąta (180° / -180°)', () => {
    const west = { ...cam, directionDeg: 180 };
    expect(isPointInCameraView(west, { x: 1, y: 5 })).toBe(true);
    expect(isPointInCameraView({ ...west, directionDeg: -180 }, { x: 1, y: 5.5 })).toBe(true);
    expect(isPointInCameraView(west, { x: 9, y: 5 })).toBe(false);
  });

  it('budynek na linii wzroku przesłania punkt', () => {
    const wall = (x, y) => x === 7 && y === 5;
    expect(isPointInCameraView(cam, { x: 9, y: 5 }, wall)).toBe(false);
    expect(isPointInCameraView(cam, { x: 9, y: 5 }, open)).toBe(true);
  });

  it('punkt wewnątrz budynku jest widoczny, gdy ściana jest w polu widzenia', () => {
    const wall = (x, y) => x === 8 && y === 5;
    expect(isPointInCameraView(cam, { x: 8, y: 5 }, wall)).toBe(true);
    expect(isPointInCameraView(cam, { x: 9, y: 5 }, wall)).toBe(false);
  });

  it('budynek obok linii wzroku nie przesłania', () => {
    const wall = (x, y) => x === 7 && y === 7;
    expect(isPointInCameraView(cam, { x: 9, y: 5 }, wall)).toBe(true);
  });

  it('kafel kamery w budynku nie blokuje własnego widoku', () => {
    const wall = (x, y) => x === 5 && y === 5;
    expect(isPointInCameraView(cam, { x: 8, y: 5 }, wall)).toBe(true);
  });

  it('zwiększone fov i range (ulepszenie) poszerzają widok', () => {
    const p = { x: 9, y: 9 }; // 45°, dystans ~5.7
    expect(isPointInCameraView({ ...cam, fov: 60 }, p)).toBe(false);
    expect(isPointInCameraView({ ...cam, fov: 120 }, p)).toBe(true);
    expect(isPointInCameraView({ ...cam, range: 5 }, p)).toBe(false);
  });
});

describe('pomocnicze', () => {
  it('angleDiffDeg zwraca najkrótszą różnicę', () => {
    expect(angleDiffDeg(350, 10)).toBeCloseTo(-20);
    expect(angleDiffDeg(10, 350)).toBeCloseTo(20);
    expect(angleDiffDeg(180, -180)).toBeCloseTo(0);
  });

  it('hasLineOfSight: pusty odcinek i odcinek z przeszkodą', () => {
    expect(hasLineOfSight({ x: 0, y: 0 }, { x: 5, y: 0 }, open)).toBe(true);
    expect(hasLineOfSight({ x: 0, y: 0 }, { x: 5, y: 0 }, (x) => x === 3)).toBe(false);
  });

  it('castRay zatrzymuje się przed budynkiem, bez przeszkód daje pełny zasięg', () => {
    expect(castRay(cam, 0, open)).toBe(6);
    expect(castRay(cam, 0, (x) => x === 8)).toBeCloseTo(2.4, 1); // krawędź kafla 8 = x 7.5
  });

  it('visibilityPolygon: wierzchołek kamery + promienie, skrócone przez budynki', () => {
    const free = visibilityPolygon(cam, open, 8);
    expect(free).toHaveLength(10);
    expect(free[0]).toEqual({ x: 5, y: 5 });
    const blocked = visibilityPolygon(cam, (x) => x === 8, 8);
    const mid = blocked[5]; // promień na wprost
    expect(mid.x).toBeLessThan(8);
  });
});
