// Pełny ekran przez Fullscreen API: działa tak samo w przeglądarce i w oknie Electrona.
// enter/exit zwracają Promise albo undefined (brak obsługi); przeglądarka wymaga gestu użytkownika.
export function createFullscreen(doc) {
  return {
    isActive: () => Boolean(doc.fullscreenElement),
    enter: () => doc.documentElement.requestFullscreen?.(),
    exit: () => doc.exitFullscreen?.(),
    // -> funkcja wypisująca
    subscribe(listener) {
      doc.addEventListener?.('fullscreenchange', listener);
      return () => doc.removeEventListener?.('fullscreenchange', listener);
    },
  };
}
