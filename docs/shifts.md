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
