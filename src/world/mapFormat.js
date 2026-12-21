// Kontrakt formatu mapy (opis: docs/map-format.md).
export const TILE_LAYERS = ['ground', 'roads', 'buildings'];
export const OBJECT_LAYERS = ['districts', 'depots', 'cameraSlots', 'intersections'];
// Warstwy opcjonalne: brak warstwy = brak obiektów (np. mapa bez szpitali wyłącza transport).
export const OPTIONAL_OBJECT_LAYERS = ['hospitals'];

export const TERRAIN_TYPES = ['grass', 'water', 'plaza'];
export const IMPASSABLE_TERRAIN = ['water'];
export const ROAD_TYPES = ['street', 'avenue', 'bridge'];
export const BRIDGE_ROAD_TYPE = 'bridge';
export const BUILDING_KINDS = ['office', 'residential', 'public'];
export const DEPOT_SERVICES = ['fire', 'ambulance', 'police'];
// Specjalizacja szpitala = rodzaj obrażeń, które leczy najlepiej.
export const HOSPITAL_SPECIALTIES = ['general', 'trauma', 'burn'];

export const FLAMMABILITY_RANGE = { min: 0, max: 1 };

// Bity odbicia/obrotu w GID Tiled.
export const GID_FLAGS_MASK = 0x1fffffff;
