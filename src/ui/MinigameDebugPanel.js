// Panel testowy (F4): uruchamia dowolną minigrę z fałszywymi parametrami.
export class MinigameDebugPanel {
  // types: lista typów minigier; onStart(type) -> uruchomienie; getIncidentId() -> wybrane zgłoszenie.
  constructor({ types, onStart, getIncidentId, parent = document.getElementById('game') }) {
    this.getIncidentId = getIncidentId;
    this.root = document.createElement('div');
    this.root.className = 'minigame-debug';
    this.root.hidden = true;
    const title = document.createElement('div');
    title.className = 'minigame-debug__title';
    title.textContent = 'Minigry (F4)';
    this.target = document.createElement('div');
    this.target.className = 'minigame-debug__target';
    this.root.append(title, this.target);
    for (const type of types) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = type;
      btn.addEventListener('click', () => onStart(type));
      this.root.append(btn);
    }
    parent.append(this.root);
  }

  toggle() {
    this.root.hidden = !this.root.hidden;
    if (!this.root.hidden) {
      const id = this.getIncidentId();
      this.target.textContent = id ? `Zgłoszenie: ${id}` : 'Bez zgłoszenia (fałszywe parametry)';
    }
  }

  destroy() {
    this.root.remove();
  }
}
