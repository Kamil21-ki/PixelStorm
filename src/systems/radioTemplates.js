// Szablony komunikatów radiowych (czysta logika, bez Phasera i bez audio).

// Podstawia {zmienne}; brakująca zmienna -> wartość z `fallbacks`, a bez niej pusty tekst.
export function fillTemplate(template, vars = {}, fallbacks = {}) {
  return template
    .replace(/\{(\w+)\}/g, (_, key) => {
      const v = vars[key];
      if (v !== undefined && v !== null && v !== '') return String(v);
      return fallbacks[key] ?? '';
    })
    .replace(/\s+([,.!?:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Losuje wariant, unikając powtórzenia poprzedniego (gdy jest z czego wybierać).
// rand: () => [0, 1). -> indeks wariantu.
export function pickVariantIndex(count, rand = Math.random, lastIndex = -1) {
  if (count <= 0) throw new Error('pickVariantIndex: brak wariantów');
  if (count === 1) return 0;
  const pool = count - (lastIndex >= 0 && lastIndex < count ? 1 : 0);
  let i = Math.min(pool - 1, Math.floor(rand() * pool));
  if (lastIndex >= 0 && lastIndex < count && i >= lastIndex) i += 1;
  return i;
}

// Warunek `match`: każde pole musi równać się wartości z payloadu (tablica = dowolna z wartości).
export function matchesPayload(match, payload = {}) {
  if (!match) return true;
  return Object.entries(match).every(([key, want]) =>
    Array.isArray(want) ? want.includes(payload[key]) : payload[key] === want,
  );
}

// Zdarzenie -> pierwszy pasujący temat z radio.json albo null. -> { id, topic }
export function resolveTopic(topics, event, payload) {
  for (const [id, topic] of Object.entries(topics)) {
    if (topic.event === event && matchesPayload(topic.match, payload)) return { id, topic };
  }
  return null;
}

// Zdarzenia, które nasłuchuje RadioSystem (bez syntetycznych typu unit:approaching).
export function radioEventNames(topics) {
  return [...new Set(Object.values(topics).map((t) => t.event))];
}

// Walidacja radio.json (używana przez validate:data i testy).
export function validateRadioData(data) {
  const fail = (id, detail) => {
    throw new Error(`radio.json: temat "${id}": ${detail}`);
  };
  for (const [id, t] of Object.entries(data.topics)) {
    if (typeof t.event !== 'string') fail(id, 'brak pola "event"');
    if (typeof t.from !== 'string') fail(id, 'brak pola "from"');
    if (!['normal', 'high', 'critical'].includes(t.priority)) fail(id, 'zły "priority"');
    if (!Array.isArray(t.variants) || t.variants.length === 0) fail(id, 'brak wariantów');
    if (t.variants.some((v) => typeof v !== 'string' || v.trim() === '')) fail(id, 'pusty wariant');
  }
}

// Tekst do syntezy mowy: bez symboli, które lektor czytałby dosłownie.
export function speechText(text) {
  return text
    .replace(/→/g, ' do ')
    .replace(/#/g, ' numer ')
    .replace(/(\d+):(\d{2})/g, (_, m, s) => `${Number(m)} min ${Number(s)} s`)
    .replace(/\bETA\b/g, 'czas dojazdu')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
