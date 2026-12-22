# Źródła i autorstwo zasobów

Rejestr wszystkich plików z `assets/` (poza `manifest.json`). **Każdy nowy plik w `assets/` musi
mieć tu wiersz** - pilnuje tego test `tests/Assets.test.js`. Kolumna „AI" mówi wprost, czy zasób
wygenerowano przy pomocy AI; dokumentacja konkursowa opiera się na tej tabeli.

Legenda kolumny **AI**: `tak` - wygenerowane przez model AI; `nie` - wykonane ręcznie lub pozyskane
z licencją; `do potwierdzenia` - autor musi uzupełnić przed złożeniem pracy.

## Zasoby w `assets/`

| Plik                     | Opis                                                                                    | Autor / narzędzie                                      | Źródło i licencja                                                 | AI  | Dodano  |
| ------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------- | --- | ------- |
| `maps/test-city.tmj`     | Testowa mapa miasta 40x30 (2 dzielnice), zestaw kafli „city-placeholder"                | Józef Woziwoda z asystentem AI (Claude Code)           | własna praca zespołu, repo projektu                               | tak | f75286c |
| `sprites/nexus.png`      | Atlas pixel art: teren, drogi, budynki, drzewa, wozy (3 stany świateł), ikony, poświata | Claude Code (kod/AI) na zlecenie Józefa Woziwody       | wygenerowane, brak zewnętrznego źródła; generator nie jest w repo | tak | 748d63b |
| `sprites/nexus.json`     | Opis klatek atlasu `nexus.png` (format Phaser „JSON hash")                              | jak `nexus.png`                                        | jak `nexus.png`                                                   | tak | 748d63b |
| `sprites/fx.fire.png`    | Cząsteczka ognia 16x16                                                                  | jak `nexus.png`                                        | jak `nexus.png`                                                   | tak | 748d63b |
| `sprites/fx.smoke.png`   | Cząsteczka dymu 16x16                                                                   | jak `nexus.png`                                        | jak `nexus.png`                                                   | tak | 748d63b |
| `sprites/fx.rain.png`    | Kafelkowalna warstwa deszczu 64x64 (bez szwu)                                           | jak `nexus.png`                                        | jak `nexus.png`                                                   | tak | 748d63b |
| `sprites/fx.fog.png`     | Kafelkowalna warstwa mgły 128x128 (bez szwu)                                            | jak `nexus.png`                                        | jak `nexus.png`                                                   | tak | 748d63b |
| `audio/ui-click.ogg`     | Kliknięcie interfejsu (0,09 s)                                                          | własna praca (synteza w kodzie, bez próbek z zewnątrz) | CC0 (brak wymaganej atrybucji)                                    | tak | P38     |
| `audio/radio-roger.ogg`  | Potwierdzenie radiowe: szum i dwa tony (0,4 s)                                          | własna praca (synteza w kodzie, bez próbek z zewnątrz) | CC0 (brak wymaganej atrybucji)                                    | tak | P38     |
| `audio/siren.ogg`        | Syrena, trzy pełne cykle (4,2 s)                                                        | własna praca (synteza w kodzie, bez próbek z zewnątrz) | CC0 (brak wymaganej atrybucji)                                    | tak | P38     |
| `audio/alarm.ogg`        | Alarm, trzy pełne cykle (1,5 s)                                                         | własna praca (synteza w kodzie, bez próbek z zewnątrz) | CC0 (brak wymaganej atrybucji)                                    | tak | P38     |
| `audio/ambient-room.ogg` | Pętla szumu serwerowni (8 s, bez szwu)                                                  | własna praca (synteza w kodzie, bez próbek z zewnątrz) | CC0 (brak wymaganej atrybucji)                                    | tak | P38     |

> Wiersze oparte o historię git (autor commitów, treść opisu commitu). Czy wygenerowano je modelem
> graficznym, czy skryptem pisanym przez AI, historia nie rozstrzyga - dlatego w obu przypadkach
> oznaczono `tak`. Józef Woziwoda: potwierdź lub popraw przed oddaniem pracy.

## Grafika generowana w kodzie (bez plików)

Gdy pliku brakuje, `src/core/Assets.js` rysuje placeholder (kolorowa figura z etykietą klucza).
Kształty i paleta: `src/core/placeholderArt.js`, `ICON_PALETTE` w `src/core/config.js`.
Autor: zespół projektu z asystentem AI (Claude Code). Licencja: jak reszta kodu.

## Biblioteki (kod, nie grafika)

| Biblioteka             | Licencja |
| ---------------------- | -------- |
| Phaser 4               | MIT      |
| EasyStar.js            | MIT      |
| Vite, Vitest, Electron | MIT      |

## Jak dodać wiersz

1. Skopiuj ostatni wiersz tabeli, wpisz ścieżkę względem `assets/`.
2. **Autor** - imię i nazwisko albo pseudonim; **Źródło** - adres URL i nazwa licencji
   (np. CC0, CC-BY 4.0 z wymaganą atrybucją) albo „własna praca".
3. **AI** - `tak`, jeśli jakakolwiek część powstała z udziałem generatora (nazwa narzędzia i wersja
   w kolumnie „Autor / narzędzie"). Zasoby CC-BY wymagają atrybucji dokładnie w tej tabeli.
