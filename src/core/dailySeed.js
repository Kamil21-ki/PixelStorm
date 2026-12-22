// Data wyzwania dnia i ziarno z niej liczone (czysta logika).
const pad = (n) => String(n).padStart(2, '0');

// Data lokalna w postaci RRRR-MM-DD.
export const dateKey = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// FNV-1a: to samo wejście daje to samo ziarno na każdym komputerze.
export function seedFromText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
