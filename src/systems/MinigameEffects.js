// Skutki minigry dla zgłoszenia. Czysta logika; format w docs/minigames.md.
// effects: {
//   outcome?: 'success' | 'failed' | null   (brak = z wyniku; null = zgłoszenie zostaje otwarte)
//   fireSuppress?: number                    (o ile stopni obniżyć ogień)
//   fireBoost?: number                       (o ile stopni podnieść ogień, np. zły środek)
//   peopleSaved?: number                     (uratowani cywile; dopisywani do zgłoszenia)
//   revealAttributes?: string[]              (id ukrytych atrybutów do ujawnienia)
// }
export const EFFECT_OUTCOMES = Object.freeze(['success', 'failed']);

// -> { outcome, suppressed, revealed } (to, co faktycznie zastosowano)
export function applyMinigameEffects({ effects = {}, success, incident, incidents, fire, source }) {
  const applied = { outcome: null, suppressed: 0, boosted: 0, peopleSaved: 0, revealed: [] };
  if (!incident || incident.isClosed) return applied;

  // Najpierw wzrost, potem gaszenie: wynik netto zależy od obu.
  if (effects.fireBoost > 0 && fire) {
    applied.boosted = fire.intensify(incident.id, effects.fireBoost);
  }
  if (effects.fireSuppress > 0 && fire) {
    applied.suppressed = fire.suppress(incident.id, effects.fireSuppress);
  }
  if (effects.peopleSaved > 0) {
    incident.peopleSaved += effects.peopleSaved;
    applied.peopleSaved = effects.peopleSaved;
  }
  for (const attrId of effects.revealAttributes ?? []) {
    if (incidents.revealAttribute(incident.id, attrId, source)) applied.revealed.push(attrId);
  }

  const outcome =
    effects.outcome === undefined ? (success ? 'success' : 'failed') : effects.outcome;
  if (EFFECT_OUTCOMES.includes(outcome) && incidents.close(incident, outcome)) {
    applied.outcome = outcome;
  }
  return applied;
}
