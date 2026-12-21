// Generuje build/icon.png (512x512) bez zależności: ciemne tło, cyjanowy pierścień, krzyż dyspozytora.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const N = 512;
const BG = [11, 18, 32];
const RING = [34, 211, 238];
const CROSS = [248, 250, 252];
const px = Buffer.alloc(N * N * 4);
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
};
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const dx = x - N / 2 + 0.5;
    const dy = y - N / 2 + 0.5;
    const r = Math.hypot(dx, dy);
    // zaokrąglony kwadrat (alfa 0 poza kształtem)
    const q = 100;
    const ex = Math.max(Math.abs(dx) - (N / 2 - 8 - q), 0);
    const ey = Math.max(Math.abs(dy) - (N / 2 - 8 - q), 0);
    const inside = Math.hypot(ex, ey) <= q;
    let c = BG;
    if (r > 150 && r < 190) c = RING;
    if ((Math.abs(dx) < 22 && Math.abs(dy) < 110) || (Math.abs(dy) < 22 && Math.abs(dx) < 110))
      c = CROSS;
    px.set([...c, inside ? 255 : 0], (y * N + x) * 4);
  }
}
const raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y++) px.copy(raw, y * (N * 4 + 1) + 1, y * N * 4, (y + 1) * N * 4);
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(N, 0);
ihdr.writeUInt32BE(N, 4);
ihdr.set([8, 6, 0, 0, 0], 8);
mkdirSync('build', { recursive: true });
writeFileSync(
  'build/icon.png',
  Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);
console.log('build/icon.png gotowy');
