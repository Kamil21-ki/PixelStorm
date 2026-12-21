// Pomocnik budowy węzłów DOM.
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Skala interfejsu (--ui-scale, CSS zoom): getBoundingClientRect daje piksele po skalowaniu,
// a wymiary w stylach są liczone przed nim - przy ustawianiu pozycji dzielimy przez tę wartość.
export function uiZoom() {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--ui-scale'),
  );
  return value > 0 ? value : 1;
}

// Przycisk z ikoną i etykietą tekstową (status nie wyłącznie kolorem).
export function button(label, className, onClick, { title, icon } = {}) {
  const b = el('button', className);
  b.type = 'button';
  if (icon) b.append(el('span', 'btn__icon', icon), document.createTextNode(` ${label}`));
  else b.textContent = label;
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

// Zamienia dzieci kontenera na węzły w podanej kolejności bez zbędnych przebudów.
export function syncChildren(parent, nodes) {
  const same =
    parent.children.length === nodes.length && nodes.every((n, i) => parent.children[i] === n);
  if (!same) parent.replaceChildren(...nodes);
}
