# Zapisy

Trzy niezależne zapisy (plik w katalogu danych użytkownika w Electronie, `localStorage` w przeglądarce):

| Zapis        | Plik / klucz                       | Moduł            | Treść                                              |
| ------------ | ---------------------------------- | ---------------- | -------------------------------------------------- |
| Kampania     | `campaign.json` / `nexus.campaign` | `SaveStore`      | budżet, gwiazdki, ulepszenia, kamery, mapa cieplna |
| Dyżur w toku | `shift.json` / `nexus.shiftSave`   | `ShiftSaveStore` | migawka stanu dyżuru (poniżej)                     |
| Ustawienia   | `nexus.settings`                   | `GameSettings`   | skala UI, skróty, dostępność                       |

## Dyżur w toku

Koperta (`ShiftSaveStore`): `{ magic, version, savedAt, shiftId, elapsedSec, checksum, payload }`.
`payload` to migawka jako tekst JSON (z zachowanym `Infinity`), `checksum` to FNV-1a z tego tekstu.
Zapis jest odrzucany (kwarantanna `shift.rejected-<czas>.json`, zapis znika, menu pokazuje komunikat),
gdy: nie jest JSON-em, nie ma `magic`, suma kontrolna się nie zgadza, wersja jest nowsza od gry,
brakuje migracji, plik przekracza 1 MB albo migawka nie przechodzi walidacji.

Migawka (`ShiftSnapshot.captureShiftState`, format `SHIFT_STATE_FORMAT`): czas gry, skala czasu,
budżet i wyposażenie centrum, zgłoszenia (wraz z kolejką następstw i ziarnem RNG), pozycje i stany
wozów (trasy, ETA, liczniki), pożary (kafle, wygasłe kafle, ziarno RNG), sygnalizacja i Zielona Fala,
pogoda, zasilanie, łączność, czujniki IoT, LPR, ocena, przebieg dyżuru i telemetria, kolejka minigier,
zajęte łóżka szpitali (sekcja `hospitals`) i pacjenci na pokładzie karetek. Zapisy sprzed szpitali
(bez sekcji `hospitals`) wczytują się ze szpitalami o początkowym obłożeniu.
Nie zapisujemy tego, co wynika z plików dyżuru i mapy (harmonogram - tylko ile pozycji zostało).

Wczytanie: świat budujemy od nowa z pliku dyżuru, potem `applyShiftState`. Menu przed wejściem
robi próbne odtworzenie w świecie bez grafiki (`checkResume`). Dalsza rozgrywka z tym samym ziarnem
jest deterministyczna (test `tests/ShiftSave.test.js` porównuje zdarzenia i stan końcowy).

Ograniczenia:

- Trwająca minigra startuje od nowa po wczytaniu.
- Dziennik łączności radiowej i wiadomości w panelach nie są odtwarzane (to nie stan symulacji).
- Zapis jest odkładany o kilka klatek, gdy któryś wóz dopiero dostaje trasę (`isQuiescent`).
- Samouczek i dyżur z użyciem narzędzi balansu: samouczek nie zapisuje; narzędzia balansu pamiętają flagę `debug`.
- Zapis dyżuru pasuje do wyposażenia centrum, z którym powstał, dlatego przy zapisie rozwój centrum jest zablokowany.

## Zmiana formatu

Podnieś `SHIFT_SAVE_VERSION` i dopisz migrację `SHIFT_MIGRATIONS[n]` (n -> n + 1).

## Tabele wyników (tryb bez końca, wyzwanie dnia)

Osobny zapis: `scores.json` (Electron) albo klucz `nexus.scores` (przeglądarka). Format:
`{ version: 1, playerName, boards: { endless: [], daily: [] } }`, wpis:
`{ id, name, date, timeSec, peopleSaved }`; po 10 najlepszych na tabelę. Uszkodzony plik trafia
do kwarantanny. „Nowa kampania” nie kasuje tabel.

Wyzwanie dnia: ziarno liczone z lokalnej daty RRRR-MM-DD. Ten sam scenariusz mają gracze z tą samą
wersją gry i `balance.endless`; wyposażenie jest bazowe (bez ulepszeń z kampanii).
