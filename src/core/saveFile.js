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
