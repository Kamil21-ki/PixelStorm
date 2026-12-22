// Zapis pliku tekstowego: pobranie w przeglądarce (BOM, żeby Excel rozpoznał UTF-8).
export function downloadText(name, text, doc = document) {
  const blob = new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  doc.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// Pobranie dowolnego pliku tekstowego (bez BOM - np. JSON powtórki).
export function downloadFile(name, text, type, doc = document) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  doc.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// Okno wyboru pliku. -> null (anulowano) | { name, text } (text null: plik większy niż maxBytes).
export function pickTextFile(accept, maxBytes, doc = document) {
  return new Promise((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('cancel', () => resolve(null));
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      resolve({ name: file.name, text: file.size > maxBytes ? null : await file.text() });
    });
    input.click();
  });
}
