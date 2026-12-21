// Eskalacja: dopóki żadna jednostka nie jest na miejscu, powaga zgłoszenia
// rośnie o 1 po każdym progu czasowym z incidents.json (escalation.thresholdsSec).
export class EscalationSystem {
  constructor({ incidents, bus }) {
    this.incidents = incidents;
    this.bus = bus;
    this.suspended = false; // god-mode (DebugTools)
  }

  // Wywołuj po IncidentSystem.update (korzysta z jego czasu gry).
  update() {
    if (this.suspended) return;
    const now = this.incidents.timeSec;
    for (const inc of this.incidents.active()) {
      if (inc.unitsOnScene.length > 0) continue;
      const thresholds = this.incidents.templates[inc.templateId].escalation.thresholdsSec;
      const elapsedSec = now - inc.createdAtSec;
      while (
        inc.escalationLevel < thresholds.length &&
        elapsedSec >= thresholds[inc.escalationLevel] * inc.escalationScale
      ) {
        inc.escalationLevel += 1;
        const previous = inc.severity;
        if (!inc.escalate()) continue;
        this.bus.emit('incident:escalated', {
          id: inc.id,
          severity: inc.severity,
          previous,
          reason: 'no-unit-on-scene',
          elapsedSec,
        });
      }
    }
  }
}
