// Siatka przejezdności: kafel przejezdny = droga; speedFactor > 1 przyspiesza.
export class CityGrid {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.passable = new Uint8Array(width * height);
    this.speedFactor = new Float32Array(width * height);
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  index(x, y) {
    return y * this.width + x;
  }

  setRoad(x, y, speedFactor) {
    const i = this.index(x, y);
    this.passable[i] = 1;
    this.speedFactor[i] = speedFactor;
  }

  isPassable(x, y) {
    return this.inBounds(x, y) && this.passable[this.index(x, y)] === 1;
  }

  getSpeedFactor(x, y) {
    return this.isPassable(x, y) ? this.speedFactor[this.index(x, y)] : 0;
  }

  // Koszt przejazdu przez kafel (odwrotność prędkości); Infinity = nieprzejezdny.
  getCost(x, y) {
    return this.isPassable(x, y) ? 1 / this.speedFactor[this.index(x, y)] : Infinity;
  }

  // Przejezdni sąsiedzi w 4 kierunkach.
  neighbors(x, y) {
    return [
      [x, y - 1],
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
    ].filter(([nx, ny]) => this.isPassable(nx, ny));
  }

  // Macierz w formacie EasyStar: 0 = przejezdny, 1 = zablokowany.
  toWalkableMatrix() {
    const rows = [];
    for (let y = 0; y < this.height; y++) {
      const row = [];
      for (let x = 0; x < this.width; x++) row.push(this.isPassable(x, y) ? 0 : 1);
      rows.push(row);
    }
    return rows;
  }
}
