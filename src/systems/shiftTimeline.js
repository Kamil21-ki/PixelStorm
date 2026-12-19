// Harmonogram dyżuru -> płaskie listy zdarzeń (czysta logika). Losowe pule
// rozstrzyga ziarno dyżuru, więc ten sam dyżur zawsze wygląda tak samo.

const MESSAGE_EVENTS = { radio: 'shift:radio', witness: 'shift:witness' };

function pickWeighted(pool, rng) {
  let r = rng() * pool.reduce((sum, e) => sum + e.weight, 0);
  for (const e of pool) {
    r -= e.weight;
    if (r < 0) return e;
  }
  return pool.at(-1);
}

// -> { incidents: [{ atSec, templateId, districtIds, position?, then? }],
//      messages: [{ atSec, event, payload }], weather: [{ atSec, rain, fog }],
//      outages: [{ atSec, districtIds }], sensorEvents: [{ atSec, sensorId, level }] }
export function buildTimeline(shift, rng, defaults) {
  const incidents = [];
  const messages = [];
  const incidentItem = (atSec, templateId, districtId, position, then) => ({
    atSec,
    templateId,
    districtIds: districtId ? [districtId] : shift.districts,
    ...(position ? { position } : {}),
    ...(then?.length ? { then } : {}),
  });

  for (const ev of shift.events) {
    if (ev.pool) {
      for (let i = 0; i < ev.count; i++) {
        const atSec = Math.round(ev.fromSec + rng() * (ev.toSec - ev.fromSec));
        const e = pickWeighted(ev.pool, rng);
        incidents.push(incidentItem(atSec, e.templateId, e.districtId));
      }
    } else if (ev.message) {
      messages.push({
        atSec: ev.atSec,
        event: MESSAGE_EVENTS[ev.message.kind],
        payload: {
          from: ev.message.from ?? defaults[ev.message.kind],
          text: ev.message.text,
        },
      });
    } else {
      incidents.push(incidentItem(ev.atSec, ev.templateId, ev.districtId, ev.position, ev.then));
      if (ev.witnessCall)
        messages.push({
          atSec: ev.atSec,
          event: MESSAGE_EVENTS.witness,
          payload: { from: defaults.witness, text: ev.witnessCall },
        });
    }
  }
  const byTime = (a, b) => a.atSec - b.atSec;
  incidents.sort(byTime);
  messages.sort(byTime);
  const weather = [...(shift.weather ?? [])].sort(byTime);
  const outages = [...(shift.outages ?? [])].sort(byTime);
  const sensorEvents = [...(shift.sensorEvents ?? [])].sort(byTime);
  return { incidents, messages, weather, outages, sensorEvents };
}
