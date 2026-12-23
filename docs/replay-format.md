# Format powtórki dyżuru

Plik `powtorka-<dyżur>-<data>.nexus-replay.json`. Zawiera wszystko, z czego buduje się świat dyżuru,
oraz wejścia gracza ze znacznikiem czasu gry. Odtwarzanie to ta sama symulacja (`ShiftWorld`) z tymi
samymi wejściami; obraz nie jest nagrywany.

## Czas

Symulacja biegnie w stałym kroku `balance.replay.tickHz` (60 Hz), niezależnie od liczby klatek.
`t` to numer kroku od startu (lub wznowienia) dyżuru. Krok obejmuje też pauzę i slow-motion:
czas rzeczywisty = `t / tickHz`, czas gry wynika z zapisanych zmian skali.

## Pola

| Pole           | Opis                                                                    |
| -------------- | ----------------------------------------------------------------------- |
| `magic`        | `"nexus-replay"`                                                        |
| `version`      | wersja formatu (`REPLAY_VERSION`, obecnie 1)                            |
| `createdAt`    | data nagrania (ISO 8601)                                                |
| `tickHz`       | krok symulacji; inny niż w grze = plik odrzucony                        |
| `dataHash`     | suma danych wpływających na symulację; inna = ostrzeżenie w konsoli     |
| `shift`        | cały obiekt dyżuru (działa też dla dyżurów z edytora i wyzwań)          |
| `seed`         | ziarno RNG (`shift.seed`); pozostałe generatory wyprowadzane są z niego |
| `upgrades`     | efekty ulepszeń (`Campaign.effects()`)                                  |
| `cameraSlots`  | dodatkowe kamery z kampanii                                             |
| `challenge`    | `null`, `"endless"` albo `"daily"`                                      |
| `initialState` | `null` albo migawka (`docs/saves.md`), gdy dyżur wznowiono z zapisu     |
| `budget`       | budżet pokazywany na pulpicie                                           |
| `debug`        | użyto narzędzi balansu (F8) - wynik może się nie odtworzyć              |
| `ticks`        | długość w krokach                                                       |
| `events`       | wejścia gracza, rosnąco po `t`                                          |
| `markers`      | `{ t, kind, label }` - cele przewijania                                 |
| `result`       | wynik oryginału: gwiazdki, statystyki, punkty, uratowani, czas          |

Liczby nieskończone są zapisane jako `{ "$num": "Infinity" }` (jak w zapisie dyżuru).

## Zdarzenia

`{ "t": 312, "cmd": { "type": "...", ... } }` - rozkaz wykonywany przed krokiem `t`
(`src/systems/ReplayCommands.js`):

| `type`                                      | Pola                   | Źródło                                      |
| ------------------------------------------- | ---------------------- | ------------------------------------------- |
| `clock`                                     | `scale`                | pauza i prędkość czasu                      |
| `dispatch`                                  | `unitId, incidentId`   | wysłanie jednostki                          |
| `transport`                                 | `unitId, hospitalId`   | wybór szpitala                              |
| `greenWave`                                 | `unitId`               | Zielona Fala z listy jednostek              |
| `greenWaveAt`                               | `intersectionId`       | kliknięcie skrzyżowania                     |
| `patrol`                                    | `areaId`               | patrol prewencyjny                          |
| `drone`                                     | `incidentId`           | dron zwiadowczy                             |
| `warn`                                      | `incidentId`           | ostrzeżenie z czujnika                      |
| `relay`                                     | `relayId`              | przekaźnik w tunelu                         |
| `lprWarn`                                   | `vehicleId`            | ostrzeżenie o pojeździe                     |
| `previews`                                  | `ids`                  | otwarte podglądy kamer (odsłaniają cechy)   |
| `minigameRequest`                           | `minigame, incidentId` | skaner wideo na żądanie                     |
| `minigameStart`                             | `minigame, incidentId` | panel testowy minigier                      |
| `minigameResult`                            | `outcome`              | wynik minigry: sukces, punkty, kary, skutki |
| `startNext`                                 | -                      | wznowienie minigry po wczytaniu zapisu      |
| `debugDispatch`, `debugBlock`, `debugSpawn` |                        | tryb debug (F3)                             |

`{ "t": 500, "note": { "type": "firefight", "action": "agent", "value": "foam" } }` - decyzja w
minigrze. Służy do analizy i podpisu na pasku powtórki; na świat działa tylko `minigameResult`.
Strumienia wody w gaszeniu (ruch myszy) nie zapisujemy.

## Odtwarzanie

Gra: menu „Wczytaj powtórkę” albo przyciski na ekranie wyniku. Bez grafiki (analiza balansu):
`runReplay({ data, map, replay })` z `src/sim/replayRun.js` -> `result` i `telemetry` (CSV jak w P18).

Ograniczenia:

- Ekrany minigier nie są odtwarzane - widać mapę w slow-motion i ostatnią decyzję.
- Samouczek nie jest nagrywany (zatrzymuje zegar w środku kroku).
- Po wyjściu do menu i „Kontynuuj” nagranie zaczyna się od wczytanego zapisu.
- Powtórka nagrana na innych danych (`data/*.json`, mapa) lub innej wersji logiki może dać inny wynik;
  pasek na końcu pokazuje, czy wynik się zgadza. `dataHash` nie obejmuje mapy ani kodu.

## Zmiana formatu

Podnieś `REPLAY_VERSION`. Starsze pliki są odrzucane z komunikatem (bez migracji).
