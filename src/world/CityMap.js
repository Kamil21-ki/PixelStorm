import { CityGrid } from './CityGrid.js';
import { MapError } from './MapError.js';
import { pointInPolygon } from './geometry.js';
import { buildRoadNetwork } from './roadNetwork.js';
import {
  BRIDGE_ROAD_TYPE,
  BUILDING_KINDS,
  DEPOT_SERVICES,
  FLAMMABILITY_RANGE,
  GID_FLAGS_MASK,
  HOSPITAL_SPECIALTIES,
  IMPASSABLE_TERRAIN,
  OBJECT_LAYERS,
  OPTIONAL_OBJECT_LAYERS,
  ROAD_TYPES,
  TERRAIN_TYPES,
  TILE_LAYERS,
} from './mapFormat.js';

// Model logiczny miasta zbudowany z pliku Tiled (.tmj). Bez zależności od Phasera.
export class CityMap {
  static fromTiled(json, file = 'mapa.tmj') {
    return new TiledParser(json, file).parse();
  }

  constructor({ width, height, tileSize, terrain, roads, buildings, grid, network, ...rest }) {
    this.width = width;
    this.height = height;
    this.tileSize = tileSize;
    this.terrain = terrain; // [y*w+x] -> 'grass' | 'water' | ...
    this.roads = roads; // [i] -> { roadType, speedFactor } | null
    this.buildings = buildings; // [i] -> { kind, flammability } | null
    this.grid = grid;
    this.intersections = network.intersections;
    this.segments = network.segments;
    this.districts = rest.districts;
    this.depots = rest.depots;
    this.cameraSlots = rest.cameraSlots;
    this.hospitals = rest.hospitals ?? [];
    this._intersectionById = network.intersectionById;
  }

  inBounds(x, y) {
    return this.grid.inBounds(x, y);
  }

  getTerrain(x, y) {
    return this.inBounds(x, y) ? this.terrain[y * this.width + x] : null;
  }

  getRoad(x, y) {
    return this.inBounds(x, y) ? this.roads[y * this.width + x] : null;
  }

  getBuilding(x, y) {
    return this.inBounds(x, y) ? this.buildings[y * this.width + x] : null;
  }

  getIntersection(id) {
    return this._intersectionById.get(id) ?? null;
  }

  getSegment(id) {
    return this.segments[id - 1] ?? null;
  }

  // Dzielnica zawierająca środek kafla albo null.
  districtAt(x, y) {
    if (!this.inBounds(x, y)) return null;
    const px = (x + 0.5) * this.tileSize;
    const py = (y + 0.5) * this.tileSize;
    return this.districts.find((d) => pointInPolygon(px, py, d.polygon)) ?? null;
  }

  worldToTile(px, py) {
    return { x: Math.floor(px / this.tileSize), y: Math.floor(py / this.tileSize) };
  }
}

class TiledParser {
  constructor(json, file) {
    this.json = json;
    this.file = file;
  }

  fail(location, detail) {
    throw new MapError(this.file, location, detail);
  }

  parse() {
    const j = this.json;
    if (j === null || typeof j !== 'object') this.fail({}, 'oczekiwano obiektu JSON');
    if (j.orientation !== 'orthogonal') {
      this.fail({ field: 'orientation' }, `oczekiwano "orthogonal", jest "${j.orientation}"`);
    }
    if (j.infinite) this.fail({ field: 'infinite' }, 'mapy nieskończone nie są obsługiwane');
    for (const f of ['width', 'height', 'tilewidth', 'tileheight']) {
      if (!Number.isInteger(j[f]) || j[f] <= 0) {
        this.fail({ field: f }, 'oczekiwano dodatniej liczby całkowitej');
      }
    }
    if (j.tilewidth !== j.tileheight) {
      this.fail({ field: 'tileheight' }, 'kafle muszą być kwadratowe (tilewidth = tileheight)');
    }
    this.width = j.width;
    this.height = j.height;
    this.tileSize = j.tilewidth;
    this.tileProps = this.parseTilesets(j.tilesets);
    this.layers = this.indexLayers(j.layers);

    const terrain = this.parseGround();
    const roads = this.parseRoads(terrain);
    const buildings = this.parseBuildings(terrain, roads);
    const grid = new CityGrid(this.width, this.height);
    roads.forEach((r, i) => {
      if (r) grid.setRoad(i % this.width, Math.floor(i / this.width), r.speedFactor);
    });

    const intersectionPoints = this.parseIntersections(grid);
    const network = buildRoadNetwork(grid, intersectionPoints, this.file);

    return new CityMap({
      width: this.width,
      height: this.height,
      tileSize: this.tileSize,
      terrain,
      roads,
      buildings,
      grid,
      network,
      districts: this.parseDistricts(),
      depots: this.parseDepots(grid),
      cameraSlots: this.parseCameraSlots(),
      hospitals: this.parseHospitals(grid),
    });
  }

  // gid -> { props, tileset, id }
  parseTilesets(tilesets) {
    if (!Array.isArray(tilesets) || tilesets.length === 0) {
      this.fail({ field: 'tilesets' }, 'brak tilesetu');
    }
    const byGid = new Map();
    for (const ts of tilesets) {
      if (ts.source) {
        this.fail(
          { field: 'tilesets' },
          `tileset zewnętrzny "${ts.source}" nie jest obsługiwany - osadź go w mapie (Embed Tileset)`,
        );
      }
      if (!Number.isInteger(ts.firstgid)) {
        this.fail({ field: 'tilesets.firstgid' }, `brak firstgid w tilesecie "${ts.name}"`);
      }
      for (const tile of ts.tiles ?? []) {
        const props = {};
        for (const p of tile.properties ?? []) props[p.name] = p.value;
        byGid.set(ts.firstgid + tile.id, { props, tileset: ts.name, id: tile.id });
      }
    }
    return byGid;
  }

  indexLayers(layers) {
    if (!Array.isArray(layers)) this.fail({ field: 'layers' }, 'brak listy warstw');
    const byName = new Map();
    // Warstwy w grupach też się liczą.
    const visit = (list) => {
      for (const l of list) {
        if (l.type === 'group') visit(l.layers ?? []);
        else byName.set(l.name, l);
      }
    };
    visit(layers);
    for (const name of TILE_LAYERS) this.requireLayer(byName, name, 'tilelayer');
    for (const name of OBJECT_LAYERS) this.requireLayer(byName, name, 'objectgroup');
    for (const name of OPTIONAL_OBJECT_LAYERS) {
      if (byName.has(name)) this.requireLayer(byName, name, 'objectgroup');
    }
    return byName;
  }

  requireLayer(byName, name, type) {
    const layer = byName.get(name);
    if (!layer) this.fail({ layer: name }, `brak wymaganej warstwy (typ ${type})`);
    if (layer.type !== type) {
      this.fail({ layer: name }, `oczekiwano typu "${type}", jest "${layer.type}"`);
    }
    if (type === 'tilelayer') {
      if (layer.encoding && layer.encoding !== 'csv') {
        this.fail(
          { layer: name, field: 'encoding' },
          `kodowanie "${layer.encoding}" nie jest obsługiwane - ustaw w Tiled "CSV"`,
        );
      }
      if (!Array.isArray(layer.data) || layer.data.length !== this.width * this.height) {
        this.fail(
          { layer: name, field: 'data' },
          `oczekiwano ${this.width * this.height} kafli (${this.width}x${this.height})`,
        );
      }
    }
  }

  // Dla każdej komórki warstwy: null (pusta) albo właściwości kafla.
  readTiles(layerName, mapper) {
    const out = new Array(this.width * this.height).fill(null);
    this.layers.get(layerName).data.forEach((raw, i) => {
      const gid = raw & GID_FLAGS_MASK;
      if (gid === 0) return;
      const x = i % this.width;
      const y = Math.floor(i / this.width);
      const tile = this.tileProps.get(gid);
      const where = `kafel (${x}, ${y})${tile ? ` [tileset "${tile.tileset}", id ${tile.id}]` : ''}`;
      const loc = { layer: layerName, where };
      const fail = (detail, field) => this.fail({ ...loc, field }, detail);
      out[i] = mapper(tile?.props ?? {}, { x, y, i, fail });
    });
    return out;
  }

  requireEnum(props, name, allowed, fail) {
    const v = props[name];
    if (v === undefined) fail(`brak właściwości "${name}"`);
    if (!allowed.includes(v)) {
      fail(`właściwość "${name}" = "${v}", dozwolone: ${allowed.join(', ')}`);
    }
    return v;
  }

  requireNumber(props, name, fail, { min, max, exclusiveMin } = {}) {
    const v = props[name];
    if (v === undefined) fail(`brak właściwości "${name}"`);
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      fail(`właściwość "${name}" musi być liczbą (jest ${JSON.stringify(v)})`);
    }
    if (exclusiveMin !== undefined && v <= exclusiveMin) {
      fail(`właściwość "${name}" = ${v} musi być większa od ${exclusiveMin}`);
    }
    if ((min !== undefined && v < min) || (max !== undefined && v > max)) {
      fail(`właściwość "${name}" = ${v} poza zakresem ${min}-${max}`);
    }
    return v;
  }

  parseGround() {
    const terrain = this.readTiles('ground', (props, { fail }) =>
      this.requireEnum(props, 'terrain', TERRAIN_TYPES, fail),
    );
    const empty = terrain.indexOf(null);
    if (empty !== -1) {
      const x = empty % this.width;
      const y = Math.floor(empty / this.width);
      this.fail({ layer: 'ground', where: `kafel (${x}, ${y})` }, 'pusty kafel podłoża');
    }
    return terrain;
  }

  parseRoads(terrain) {
    return this.readTiles('roads', (props, { i, fail }) => {
      const roadType = this.requireEnum(props, 'roadType', ROAD_TYPES, fail);
      const speedFactor = this.requireNumber(props, 'speedFactor', fail, { exclusiveMin: 0 });
      if (IMPASSABLE_TERRAIN.includes(terrain[i]) && roadType !== BRIDGE_ROAD_TYPE) {
        fail(`droga "${roadType}" na terenie "${terrain[i]}" - użyj roadType "bridge"`);
      }
      return { roadType, speedFactor };
    });
  }

  parseBuildings(terrain, roads) {
    return this.readTiles('buildings', (props, { i, fail }) => {
      const kind = this.requireEnum(props, 'kind', BUILDING_KINDS, fail);
      const flammability = this.requireNumber(props, 'flammability', fail, FLAMMABILITY_RANGE);
      if (roads[i]) fail('budynek stoi na drodze');
      if (IMPASSABLE_TERRAIN.includes(terrain[i])) fail(`budynek na terenie "${terrain[i]}"`);
      return { kind, flammability };
    });
  }

  objects(layerName) {
    return this.layers.get(layerName)?.objects ?? [];
  }

  objectLoc(layer, obj) {
    return { layer, where: `obiekt id ${obj.id}${obj.name ? ` "${obj.name}"` : ''}` };
  }

  props(obj) {
    const out = {};
    for (const p of obj.properties ?? []) out[p.name] = p.value;
    return out;
  }

  // Punkt -> kafel; wymaga obiektu typu punkt w granicach mapy.
  pointTile(layer, obj) {
    const loc = this.objectLoc(layer, obj);
    if (!obj.point) this.fail(loc, 'oczekiwano obiektu typu punkt (Insert Point)');
    const tile = { x: Math.floor(obj.x / this.tileSize), y: Math.floor(obj.y / this.tileSize) };
    if (tile.x < 0 || tile.y < 0 || tile.x >= this.width || tile.y >= this.height) {
      this.fail(loc, `punkt poza mapą (kafel ${tile.x}, ${tile.y})`);
    }
    return tile;
  }

  parseIntersections(grid) {
    const ids = new Set();
    return this.objects('intersections').map((obj) => {
      const loc = this.objectLoc('intersections', obj);
      const id = this.props(obj).intersectionId;
      if (!Number.isInteger(id) || id <= 0) {
        this.fail(
          { ...loc, field: 'intersectionId' },
          'brak lub błędna wartość - oczekiwano dodatniej liczby całkowitej',
        );
      }
      if (ids.has(id)) this.fail({ ...loc, field: 'intersectionId' }, `powtórzony numer ${id}`);
      ids.add(id);
      const tile = this.pointTile('intersections', obj);
      if (!grid.isPassable(tile.x, tile.y)) {
        this.fail(loc, `skrzyżowanie poza drogą (kafel ${tile.x}, ${tile.y})`);
      }
      return { id, tile };
    });
  }

  parseDistricts() {
    const ids = new Set();
    const districts = this.objects('districts').map((obj) => {
      const loc = this.objectLoc('districts', obj);
      const { districtId } = this.props(obj);
      if (!obj.name) this.fail({ ...loc, field: 'name' }, 'dzielnica musi mieć nazwę');
      if (typeof districtId !== 'string' || districtId === '') {
        this.fail({ ...loc, field: 'districtId' }, 'brak identyfikatora dzielnicy');
      }
      if (ids.has(districtId)) {
        this.fail({ ...loc, field: 'districtId' }, `powtórzony identyfikator "${districtId}"`);
      }
      ids.add(districtId);
      if (!Array.isArray(obj.polygon) || obj.polygon.length < 3) {
        this.fail(loc, 'oczekiwano poligonu (co najmniej 3 wierzchołki)');
      }
      return {
        id: districtId,
        name: obj.name,
        polygon: obj.polygon.map((p) => ({ x: obj.x + p.x, y: obj.y + p.y })),
      };
    });
    if (districts.length === 0) this.fail({ layer: 'districts' }, 'brak dzielnic');
    return districts;
  }

  parseDepots(grid) {
    return this.objects('depots').map((obj) => {
      const loc = this.objectLoc('depots', obj);
      const { service } = this.props(obj);
      if (!DEPOT_SERVICES.includes(service)) {
        this.fail(
          { ...loc, field: 'service' },
          `"${service}" - dozwolone: ${DEPOT_SERVICES.join(', ')}`,
        );
      }
      const tile = this.pointTile('depots', obj);
      const accessTile = this.accessTileFor(grid, tile);
      if (!accessTile) this.fail(loc, 'baza nie przylega do drogi (sprawdź 4 sąsiednie kafle)');
      return { id: obj.id, name: obj.name, service, tile, accessTile };
    });
  }

  // Kafel wjazdu: sam punkt albo sąsiad (4 kierunki) będący drogą.
  accessTileFor(grid, tile) {
    const access = [
      [tile.x, tile.y],
      [tile.x, tile.y - 1],
      [tile.x + 1, tile.y],
      [tile.x, tile.y + 1],
      [tile.x - 1, tile.y],
    ].find(([x, y]) => grid.isPassable(x, y));
    return access ? { x: access[0], y: access[1] } : null;
  }

  parseHospitals(grid) {
    const names = new Set();
    return this.objects('hospitals').map((obj) => {
      const loc = this.objectLoc('hospitals', obj);
      const { capacity, specialty } = this.props(obj);
      if (!obj.name) this.fail({ ...loc, field: 'name' }, 'szpital musi mieć nazwę');
      if (names.has(obj.name)) {
        this.fail({ ...loc, field: 'name' }, `powtórzona nazwa "${obj.name}"`);
      }
      names.add(obj.name);
      if (!Number.isInteger(capacity) || capacity <= 0) {
        this.fail(
          { ...loc, field: 'capacity' },
          'brak lub błędna wartość - oczekiwano dodatniej liczby całkowitej',
        );
      }
      if (!HOSPITAL_SPECIALTIES.includes(specialty)) {
        this.fail(
          { ...loc, field: 'specialty' },
          `"${specialty}" - dozwolone: ${HOSPITAL_SPECIALTIES.join(', ')}`,
        );
      }
      const tile = this.pointTile('hospitals', obj);
      const accessTile = this.accessTileFor(grid, tile);
      if (!accessTile) this.fail(loc, 'szpital nie przylega do drogi (sprawdź 4 sąsiednie kafle)');
      return { id: obj.id, name: obj.name, capacity, specialty, tile, accessTile };
    });
  }

  parseCameraSlots() {
    return this.objects('cameraSlots').map((obj) => ({
      id: obj.id,
      tile: this.pointTile('cameraSlots', obj),
    }));
  }
}
