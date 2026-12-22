// Kontekst walidacji dyżurów - wspólny dla gry (validate:data), testów i edytora.
export function buildShiftContext({ data, map }) {
  return {
    templates: data.incidents.templates,
    vehicles: data.vehicles,
    districtIds: map.districts.map((d) => d.id),
    cameraSlotIds: map.cameraSlots.map((s) => s.id),
    // Sloty kupowane w rozwoju centrum nie mogą być kamerami startowymi.
    reservedSlotIds: data.upgrades?.placementSlots ?? [],
    radioEvents: Object.values(data.radio.topics).map((t) => t.event),
    zones: data.zones,
    massEvents: data['mass-events'],
    map,
  };
}
