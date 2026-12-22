// Podgląd mapy miasta na canvasie: teren, drogi, budynki, dzielnice, kamery i miejsca zdarzeń.
import { MAP_COLORS } from '../src/core/config.js';

const TILE = 16;
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

export function drawMap(canvas, map, { cameras = [], reserved = [], markers = [] }) {
  canvas.width = map.width * TILE;
  canvas.height = map.height * TILE;
  const g = canvas.getContext('2d');
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const road = map.getRoad(x, y);
      const building = map.getBuilding(x, y);
      g.fillStyle = road
        ? '#56617a'
        : building
          ? '#2f4a6b'
          : hex(MAP_COLORS.terrain[map.getTerrain(x, y)]);
      g.fillRect(x * TILE, y * TILE, TILE - 1, TILE - 1);
    }
  }

  const scale = TILE / map.tileSize;
  g.strokeStyle = '#9aa6c0';
  g.fillStyle = '#e6edf7';
  g.font = 'bold 13px sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'top';
  for (const d of map.districts) {
    g.beginPath();
    d.polygon.forEach((p) => g.lineTo(p.x * scale, p.y * scale));
    g.closePath();
    g.stroke();
    g.fillText(d.name, d.polygon[0].x * scale + 4, d.polygon[0].y * scale + 4);
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const dot = ({ x, y }, color, label) => {
    const cx = (x + 0.5) * TILE;
    const cy = (y + 0.5) * TILE;
    g.fillStyle = color;
    g.beginPath();
    g.arc(cx, cy, TILE * 0.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0b0f1a';
    g.font = 'bold 11px sans-serif';
    g.fillText(label, cx, cy);
  };
  for (const slot of map.cameraSlots) {
    const color = cameras.includes(slot.id)
      ? '#3ddc97'
      : reserved.includes(slot.id)
        ? '#56617a'
        : '#9aa6c0';
    dot(slot.tile, color, String(slot.id));
  }
  for (const m of markers) dot(m.position, m.selected ? '#ffc857' : '#ff7a7a', String(m.label));
}

export function tileAt(canvas, event) {
  const r = canvas.getBoundingClientRect();
  return {
    x: Math.floor(((event.clientX - r.left) * canvas.width) / r.width / TILE),
    y: Math.floor(((event.clientY - r.top) * canvas.height) / r.height / TILE),
  };
}
