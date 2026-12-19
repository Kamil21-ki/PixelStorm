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
| `weather`             | opcjonalnie `[{ atSec, rain?, fog? }]`                                                                                                                  |
| `events`              | harmonogram (niżej)                                                                                                                                     |
| `stars`               | progi `"1"`, `"2"`, `"3"`: `{ maxAvgReactionSec, minSaved, maxLost }`; wszystkie warunki progu muszą być spełnione, wyższy próg nie może być łatwiejszy |
| `requires`            | opcjonalnie lista `id` dyżurów, które trzeba ukończyć; domyślnie poprzedni wg `order`                                                                   |

## Zdarzenia (`events`)

- Stała godzina: `{ "atSec", "templateId", "districtId"?, "position"?: {x,y}, "witnessCall"? }` - `witnessCall` to tekst zgłoszenia świadka nadany razem ze zgłoszeniem.
- Losowa pula: `{ "fromSec", "toSec", "count", "pool": [{ "templateId", "weight", "districtId"? }] }`.
- Komunikat: `{ "atSec", "message": { "kind": "radio" | "witness", "text", "from"? } }`.

Dyżur zaliczony = co najmniej 1 gwiazdka; to odblokowuje następny. Czas reakcji = od zgłoszenia do wysłania pierwszego wozu;
uratowane = zgłoszenia zamknięte `success`; straty = reszta (w tym niedokończone po czasie dyżuru + `overtimeGraceSec`).

Po dyżurze `ScoringSystem` liczy też ocenę punktową i budżet na rozwój centrum - zob. `docs/campaign.md`.
