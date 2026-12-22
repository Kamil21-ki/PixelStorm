# Dyżury (`data/shifts/*.json`)

Nowy dyżur = nowy plik w `data/shifts/`; kod się nie zmienia. Nazwa pliku (bez `.json`) musi równać się polu `id`.
Sprawdzenie: `npm run validate:data` (błędy w formacie `plik: ścieżka.pola: opis`).

| Pole                  | Opis                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `order`, `name` | identyfikator (= nazwa pliku), kolejność w kampanii (unikalna, od 1), nazwa                                                                             |
| `districts`           | `districtId` dzielnic z mapy (`office-center`, `residential`); zawężają losowanie miejsc                                                                |
| `durationSec`, `seed` | czas dyżuru; ziarno losowych pul (ten sam dyżur = te same zdarzenia)                                                                                    |
| `briefing`            | `{ title, paragraphs[], objectives[]? }` - tekst odprawy                                                                                                |
| `start`               | `{ units: { typWozu: liczba }, cameras: [slotId], budget }` (typy z `vehicles.json`, sloty z mapy)                                                      |
| `weather`             | opcjonalnie `[{ atSec, rain?, fog? }]` - mgła i ulewa; skutki w `balance.weather` (niżej)                                                               |
| `outages`             | opcjonalnie `[{ atSec, districtIds[] }]` - awaria zasilania w dzielnicach dyżuru (niżej)                                                                |
| `events`              | harmonogram (niżej)                                                                                                                                     |
| `stars`               | progi `"1"`, `"2"`, `"3"`: `{ maxAvgReactionSec, minSaved, maxLost }`; wszystkie warunki progu muszą być spełnione, wyższy próg nie może być łatwiejszy |
| `requires`            | opcjonalnie lista `id` dyżurów, które trzeba ukończyć; domyślnie poprzedni wg `order`                                                                   |

## Edytor dyżurów (`npm run editor`)

Strona `editor/index.html` (adres http://localhost:5174/editor/index.html) z formularzem, osią czasu, wyborem miejsca na podglądzie
mapy i walidacją na żywo - tym samym modułem, którego używa `npm run validate:data` (`src/systems/shiftValidation.js`).
"Zapisz do data/shifts" zapisuje `data/shifts/<id>.json`; zapis przy błędach jest zablokowany, a nadpisanie innego pliku wymaga potwierdzenia.
"Otwórz dyżur z gry" i "Importuj plik" wczytują istniejące dyżury; pola, których formularz nie obsługuje, nie są gubione.
Awarie, czujniki, tunel, LPR, zdarzenia masowe i łańcuchy `then` edytuje się jako JSON w sekcji "Zaawansowane" i przy zdarzeniu.

W `npm run dev` nowy dyżur jest widoczny od razu; do paczki .exe trafia po `npm run electron:build`.
`position` musi leżeć na mapie, na kaflu pasującym do szablonu (droga / budynek) i w dzielnicy zdarzenia, a `start.cameras`
nie może zawierać slotów z `upgrades.placementSlots`.

## Zdarzenia (`events`)

- Stała godzina: `{ "atSec", "templateId", "districtId"?, "position"?: {x,y}, "witnessCall"?, "then"? }` - `witnessCall` to tekst zgłoszenia świadka nadany razem ze zgłoszeniem; `then` to zdarzenia złożone (niżej).
- Losowa pula: `{ "fromSec", "toSec", "count", "pool": [{ "templateId", "weight", "districtId"? }] }`.
- Komunikat: `{ "atSec", "message": { "kind": "radio" | "witness", "text", "from"? } }`.

Dyżur zaliczony = co najmniej 1 gwiazdka; to odblokowuje następny. Czas reakcji = od zgłoszenia do wysłania pierwszego wozu;
uratowane = zgłoszenia zamknięte `success`; straty = reszta (w tym niedokończone po czasie dyżuru + `overtimeGraceSec`).

Po dyżurze `ScoringSystem` liczy też ocenę punktową i budżet na rozwój centrum - zob. `docs/campaign.md`.

## Pogoda, awarie zasilania i zdarzenia złożone

**Pogoda** (`weather`): `rain` (ulewa) i `fog` (mgła) włączane od `atSec`. Efekty z `balance.weather.{rain,fog}`: `cameraRangeMultiplier`
skraca zasięg kamer AI (kamera widzi mniej, więc wykrywa później), `speedMultiplier` zwalnia pojazdy na każdej drodze, a
`cornerSpeedMultiplier` dodatkowo na zakrętach i skrzyżowaniach (dłuższa droga hamowania). Mgła i deszcz się mnożą, ETA wozów to uwzględnia.
Warstwy wizualne (deszcz, mgła) włącza ta sama zmiana pogody.

**Awaria zasilania** (`outages`): `{ "atSec", "districtIds": ["office-center"] }`. W dzielnicy gasną światła (skrzyżowania bez sygnalizacji,
pojazdy zwalniają - `balance.power`), Zielona Fala przestaje tam działać (`blackout`), trasy omijają ciemne skrzyżowania, a kamery dzielnicy
są wyłączone (nie wykrywają zgłoszeń). Powstaje zgłoszenie techniczne (`balance.power.repairTemplateId`, wymaga straży); jego opanowanie
przywraca zasilanie. Gdy zgłoszenie przepadnie, dzielnica zostaje ciemna do końca dyżuru. Dzielnice muszą należeć do `districts` dyżuru.

**Zdarzenia złożone** (`then` przy zdarzeniu o stałej godzinie): lista następstw
`{ "afterSec", "templateId", "radiusTiles"?, "unlessResolved"?, "then"? }`. Następstwo powstaje `afterSec` po zgłoszeniu nadrzędnym, w pobliżu
jego miejsca (`radiusTiles`, domyślnie `balance.incidents.chainRadiusTiles`; gdy brak miejsca w promieniu - najbliższe pasujące).
`unlessResolved: true` odwołuje następstwo, jeśli nadrzędne zgłoszenie opanowano przed czasem. Łańcuchy można zagnieżdżać
(kolizja -> pożar -> wyciek; do 4 poziomów). Następstwa liczą się do liczby zdarzeń dyżuru, a dyżur nie kończy się, dopóki któreś czeka.

## Czujniki IoT, tunel i LPR (`data/zones.json`)

Strefy (przemysłowe i tunele) opisuje `data/zones.json`: prostokąt kafli, liczba obecnych osób (`occupants`), czujniki (`id`, `type`, `tile`,
`alertTemplateId`, `redTemplateId`) i, w tunelu, `portals` oraz przekaźniki (`relays`). Dyżur korzysta z nich przez opcjonalne sekcje:

- `sensorEvents`: `[{ "atSec", "sensorId", "level": "yellow" | "red" }]`. **Żółty** tworzy zgłoszenie ostrzegawcze (limit czasu =
  `balance.sensors.alertWarnWindowSec`). Opanowane - katastrofie zapobieżono; zignorowane - czujnik robi się **czerwony** i powstaje zgłoszenie
  z `redTemplateId`, eskalujące szybciej (`redEscalationScale`), dopóki pierwszy wóz nie wyjedzie w ciągu `fastReactionSec`. Czerwony można też
  zadać wprost. Przycisk "Ostrzeż obecnych w strefie" ratuje `warnSavedFraction` osób ze strefy i wydłuża limit czasu czerwonego zgłoszenia.
  Każdy odczyt liczy się do zdarzeń dyżuru przy progach gwiazdek.
- `comms`: `{ "relaysAvailable"?, "active"?: [relayId] }`. Obecność sekcji włącza zanik łączności w tunelach: poniżej głębokości
  `balance.comms.deadDepthTiles` wóz nie przyjmuje rozkazów i nie melduje przybycia. Gracz klika przekaźnik na mapie (limit `relaysAvailable`,
  uruchomienie `relayActivationSec`, zasięg `relayRadiusTiles`).
- `lpr`: `{ "vehicles": [{ id, plate, label, cargo: "hazmat" | "civil", startSec, from, to, route? }] }`. Pojazd jedzie trasą (`route` albo
  najkrótsza `from` -> `to`) z prędkością `balance.lpr.tilesPerSec`. Ślad i ostrzeżenie wymagają ulepszenia `ext-lpr`; bez niego cysterna
  i tak wywoła `balance.lpr.consequenceTemplateId`, jeśli dojedzie do aktywnego pożaru.

## Zdarzenia masowe (`data/mass-events.json`)

Duże wydarzenie (koncert, mecz, awaria transportu) w strefie mapy generuje serię zgłoszeń w falach o rosnącej intensywności i korkuje
drogi dojazdowe. Dyżur odwołuje się do niego opcjonalną sekcją `massEvents`: `[{ "eventId", "atSec" }]` (wydarzenie musi zmieścić się
w `durationSec` dyżuru). Zgłoszenia wydarzenia liczą się do zdarzeń dyżuru przy progach gwiazdek.

`data/mass-events.json`: `types` (nazwy typów), `announceLeadSec` (ile sekund przed startem baner pokazuje odliczanie) i `events`.
Wydarzenie: `type`, `name`, `zone: { name, rect: { x, y, w, h } }` (kafle mapy), `durationSec`,
`congestion: { peak, radiusTiles, rampSec, decaySec }` i `waves`.

- **Fala**: `{ offsetSec, spreadSec, minor: [{ templateId, count }], major?: [templateId] }`. Drobne zgłoszenia rozkładają się losowo (ziarno
  dyżuru) w `spreadSec` od `offsetSec` (czas od startu wydarzenia), poważne wpadają w połowie okna fali. Liczba drobnych nie może maleć
  z falą, w całym wydarzeniu jest 1-2 poważnych. Miejsca losujemy z kafli strefy pasujących do szablonu (`placement`).
- **Korek**: do zatłoczenia kafla drogi (`TrafficModel`) dochodzi `peak` x poziom x spadek z odległością od strefy (0 po `radiusTiles`).
  Poziom rośnie liniowo przez `rampSec` przed startem, do końca wydarzenia wynosi 1, potem opada przez `decaySec`. Zielona Fala zdejmuje
  część całego zatłoczenia, razem z tym dodatkowym.
- **Zdarzenia**: `mass:start`, `mass:wave` (każda fala), `mass:end` (zob. `docs/EVENTS.md`). Zgłoszenia mają `massEventId`; lista zgłoszeń
  grupuje je pod wspólnym nagłówkiem, a baner nad listą pokazuje odliczanie i liczbę aktywnych.

Plan fal jest liczony raz przy budowie świata i trafia do zwykłego harmonogramu zgłoszeń, więc zapis dyżuru nie ma osobnego stanu
(po wczytaniu `MassEventSystem.syncTo` uznaje za ogłoszone to, co minęło). Dyżur `06-wydarzenie-masowe` (koncert, 25 zgłoszeń w czterech
falach przy 7 wozach) wymaga priorytetyzacji: poważne najpierw, drobne rozłożone między wolne jednostki.

## Analityk AI (symulacja predykcyjna)

`RiskModel` dzieli miasto na kwartały (`balance.riskModel.blockTiles` kafli) i liczy ryzyko z pięciu cech: historia zgłoszeń (telemetria
dyżuru), pogoda, godzina dyżuru, czujniki IoT oraz wiek i palność zabudowy. Wagi, progi i parametry patrolu: `balance.riskModel`.
To uproszczony model bez uczenia maszynowego i bez zewnętrznego API; panel w grze mówi to wprost. Jest deterministyczny: losowy składnik
(szum "model czasem się myli") zależy tylko od ziarna dyżuru, kwartału i okresu odświeżenia (`refreshSec`).

- Dyżur może mieć opcjonalne `startHour` (0-24, domyślnie `riskModel.defaultStartHour`); godzina płynie `secondsPerGameHour` s dyżuru na godzinę.
- Wiek budynku wynika z rodzaju zabudowy (`riskModel.buildingAgeYears`), bo mapa Tiled nie ma pola wieku.
- Patrol prewencyjny: najbliższy wolny radiowóz jedzie do kwartału i stoi `patrol.stationSec` s. Ryzyko kwartału spada o `patrol.riskReduction`;
  zgłoszenie, które w tym czasie powstanie w kwartale, jest od razu wykryte i ma limit czasu x `patrol.timeLimitMultiplier` (trafne ostrzeżenie).
  Patrol bez zgłoszenia to fałszywe ostrzeżenie: jednostka traci czas (statystyka `wastedUnitSec`).
- Ulepszenia `ext-analyst-1`/`ext-analyst-2` (efekt `analystAccuracy`) zmniejszają szum modelu.
