# Ocena dyżuru, rozwój centrum i zapis kampanii

## Ocena (`ScoringSystem`, parametry w `balance.scoring`)

Po dyżurze raport zawiera wynik (0-`maxScore` + punkty za uratowane osoby), cztery kategorie (0-1, wagi w `weights`) i tabelę zdarzeń.

| Kategoria        | Co liczy                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| `reaction`       | czas od pojawienia się zgłoszenia (wykrycia) do przybycia pierwszego wozu; `fastSec` → 1, `slowSec` → 0   |
| `rescue`         | odsetek zgłoszeń zamkniętych sukcesem (osoby uratowane w minigrach dają dodatkowo `pointsPerPersonSaved`) |
| `dispatch`       | wysłane vs wymagane służby; zbędny wóz kosztuje `dispatch.wrongUnitPenalty`                               |
| `infrastructure` | `1 - straty / infrastructure.lossCap` (straty liczy `FireSystem`)                                         |

Werdykt zdarzenia (`verdicts`): `excellent`, `good`, `slow`, `wrongUnits`, `failed`, `unresolved`.
Gwiazdki (zaliczenie dyżuru, odblokowanie następnego) nadal wynikają z progów `stars` w pliku dyżuru
(`docs/shifts.md`; tam czas reakcji = do wysłania wozu). Ocena punktowa jest osobna i służy do budżetu.

Budżet za dyżur = `budget.perStar[gwiazdki] + wynik * budget.perScorePoint`. Powtórka ukończonego dyżuru i dyżur
niezaliczony płacą `budget.replayFraction` tej kwoty. Budżet startowy kampanii: `budget.startingBudget`.

## Ulepszenia (`data/upgrades.json`)

`branches` (kolumny drzewka), `placementSlots` (sloty mapy dostępne do montażu kamer; nie mogą być kamerami
startowymi dyżurów) i `nodes`:

| Pole                   | Opis                                                                                                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `branch`, `tier`       | gałąź i poziom (wymagane ulepszenie musi mieć niższy tier)                                                                                                     |
| `name`, `description`  | teksty w UI                                                                                                                                                    |
| `cost`                 | koszt w zł                                                                                                                                                     |
| `requires`, `minStars` | wymagane ulepszenia i łączna liczba gwiazdek w kampanii                                                                                                        |
| `effects`              | `cameraSlots {count}`, `cameraFov {deg}`, `cameraRange {tiles}`, `vehicle {vehicle, speedPct?, accelerationPct?, capabilities?}`, `feature {id: lpr \| drone}` |

`cameraSlots` daje wolne kamery do zamontowania na ekranie rozwoju (klik w slot; czerwone = martwa strefa).
`vehicle` zmienia kopię `vehicles.json` użytą na dyżurze. `feature` tylko zapisuje odblokowanie rozszerzenia
(LPR, drony) - ich działanie w grze to osobne zadanie. Walidacja: `npm run validate:data`.

## Zapis kampanii (`src/core/SaveStore.js`)

Format: `{ version, savedAt, campaign: { budget, progress, upgrades, cameras, tutorialDone?, heatmap? } }` (`tutorialDone`: samouczek ukończony lub pominięty; brak pola = nie; `heatmap`: `{ [shiftId]: [[x, y, typ], ...] }` - zgłoszenia ostatniego przebiegu każdego dyżuru, powtórka zastępuje wpis, dyżur z narzędziami balansu nie zapisuje, limit `balance.heatmap.maxStoredPerShift`; brak pola = pusta mapa), bieżąca `SAVE_VERSION = 1`.
Starszy zapis przechodzi przez łańcuch `MIGRATIONS[n]` (n → n+1). Stary postęp z `nexus.shiftProgress.v1`
(przed P20) jest przenoszony przy pierwszym uruchomieniu.

- Przeglądarka: `localStorage`, klucz `nexus.campaign`.
- Electron: `campaign.json` w katalogu danych użytkownika (`app.getPath('userData')`), zapis atomowy
  (plik tymczasowy + rename), kopia poprzedniego zapisu `campaign.json.bak`; most IPC `window.nexus.save`.
- Uszkodzony albo nowszy zapis nie jest nadpisywany po cichu: trafia do kwarantanny
  (`campaign.rejected-<czas>.json` / klucz `.rejected`), a gra zaczyna nową kampanię.
