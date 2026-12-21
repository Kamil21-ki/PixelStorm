// Napisy końcowe: zespół z data/credits.json i informacja o AI zgodna z rejestrem CREDITS.md.

// Wiersze tabeli zasobów z CREDITS.md -> [{ file, ai }] (ai: 'tak' | 'nie' | 'do potwierdzenia').
export function parseCreditsAssets(markdown) {
  const rows = [];
  let aiColumn = -1;
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells[0] === 'Plik') {
      aiColumn = cells.indexOf('AI');
      continue;
    }
    if (aiColumn < 0 || !cells[0].startsWith('`')) continue;
    rows.push({ file: cells[0].replaceAll('`', ''), ai: cells[aiColumn].toLowerCase() });
  }
  return rows;
}

// -> { total, ai, pending }: ile zasobów ma udział AI (`tak`) i ile czeka na potwierdzenie autora.
export function summarizeAi(assets) {
  return {
    total: assets.length,
    ai: assets.filter((a) => a.ai === 'tak').length,
    pending: assets.filter((a) => a.ai === 'do potwierdzenia').length,
  };
}

// Linie ekranu napisów: [{ kind: 'title' | 'heading' | 'person' | 'text', text, role? }].
export function creditsLines(credits, assets) {
  const sum = summarizeAi(assets);
  const aiCount = `Zasoby w katalogu assets/ z udziałem AI: ${sum.ai} z ${sum.total}${
    sum.pending ? ` (do potwierdzenia: ${sum.pending})` : ''
  }.`;
  return [
    { kind: 'title', text: credits.project },
    { kind: 'text', text: credits.contest },
    { kind: 'heading', text: 'Zespół' },
    ...credits.team.map((p) => ({ kind: 'person', text: p.name, role: p.role })),
    { kind: 'heading', text: 'Użycie sztucznej inteligencji' },
    { kind: 'text', text: credits.ai.statement },
    { kind: 'text', text: aiCount },
    { kind: 'heading', text: 'Biblioteki' },
    { kind: 'text', text: credits.libraries.join(' · ') },
  ];
}
