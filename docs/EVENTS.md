# Zdarzenia EventBus

Nowe zdarzenie dopisz tutaj w tym samym commicie, w którym je dodajesz.

| Zdarzenie            | Payload                                                    | Opis                                                                                                                  |
| -------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `incident:created`   | `{ id, type, templateId, position, districtId, severity }` | Wpłynęło zgłoszenie (stan `reported`; `position`: rzeczywisty kafel).                                                 |
| `incident:updated`   | `{ id, state, previous }`                                  | Zmiana stanu zgłoszenia (`reported` → `detected` → `dispatched` → `onScene` → `resolved` / `failed`).                 |
| `incident:focus`     | `{ id, source }`                                           | Wybór zgłoszenia (`id: null` = odznaczenie; `source`: `list` - mapa centruje się na zdarzeniu, `map` - klik w ikonę). |
| `incident:detected`  | `{ id, source }`                                           | Wykryte przez kamerę AI (`source` = id kamery, np. `cam-6`), czujnik lub zgłoszenie.                                  |
| `incident:resolved`  | `{ id, outcome, elapsedSec }`                              | Zdarzenie zakończone (`outcome`: `success` / `failed` / `timeout`).                                                   |
| `camera:upgraded`    | `{ id, fovDeg, rangeTiles }`                               | Ulepszono kamerę AI (nowy kąt widzenia i zasięg po modyfikatorach); otwarte zgłoszenia sprawdzane ponownie.           |
| `unit:dispatched`    | `{ unitId, incidentId, etaSec, target }`                   | Wóz wysłany do zdarzenia (`incidentId: null` = wysłanie z debug, `target`: kafel `{ x, y }`).                         |
| `unit:rerouted`      | `{ unitId, etaSec }`                                       | Trasa wozu przeliczona po blokadzie drogi.                                                                            |
| `unit:arrived`       | `{ unitId, incidentId }`                                   | Wóz dotarł na miejsce.                                                                                                |
| `unit:returned`      | `{ unitId }`                                               | Wóz wrócił do bazy.                                                                                                   |
| `minigame:start`     | `{ type, incidentId, durationSec }`                        | Start minigry (overlay).                                                                                              |
| `minigame:end`       | `{ type, incidentId, result, score }`                      | Koniec minigry.                                                                                                       |
| `clock:timescale`    | `{ scale, previous }`                                      | Zmiana skali czasu gry (GameClock).                                                                                   |
| `radio:message`      | `{ id, from, text, priority }`                             | Komunikat łączności radiowej.                                                                                         |
| `score:changed`      | `{ total, delta, reason }`                                 | Zmiana punktacji.                                                                                                     |
| `map:loaded`         | `{ width, height, districts }`                             | Mapa miasta wczytana w scenie City (`districts`: `[{ id, name }]`).                                                   |
| `map:tile-blocked`   | `{ x, y }`                                                 | Kafel drogi zablokowany (wypadek, pożar); trasy w ruchu się przeliczają.                                              |
| `map:tile-unblocked` | `{ x, y }`                                                 | Blokada kafla zdjęta; czekające wozy ponawiają trasę.                                                                 |
| `map:district-hover` | `{ districtId }`                                           | Kursor wszedł nad inną dzielnicę (`null` = poza dzielnicą).                                                           |
