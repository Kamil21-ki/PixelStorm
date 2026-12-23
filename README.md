# NEXUS: Smart City Command

#https://kamil21-ki.github.io/PixelStorm/

Taktyczna gra czasu rzeczywistego (widok 2D z góry): dyspozytor Zintegrowanego Centrum Zarządzania
Kryzysowego inteligentnego miasta. Projekt konkursowy PixelStorm PCEiKZ, Smart City 2026/27.
Stos: Phaser 4, Vite, Electron, Vitest. Wymagany Node.js >= 20.19.

## Komendy

| Komenda                  | Działanie                                                |
| ------------------------ | -------------------------------------------------------- |
| `npm install`            | instalacja zależności                                    |
| `npm run dev`            | gra w przeglądarce (http://localhost:5173)               |
| `npm test`               | testy (Vitest)                                           |
| `npm run lint`           | ESLint i Prettier (sprawdzenie)                          |
| `npm run format`         | Prettier (formatowanie)                                  |
| `npm run editor`         | edytor dyżurów (http://localhost:5174/editor/index.html) |
| `npm run validate:data`  | walidacja `data/*.json`                                  |
| `npm run build`          | build webowy do `dist/`                                  |
| `npm run build:web`      | build na GitHub Pages do `dist-web/`                     |
| `npm run preview:web`    | podgląd buildu z `dist-web/`                             |
| `npm run smoke:web`      | test dymny w Chrome (Boot → Menu → City, zapis)          |
| `npm run electron:dev`   | okno Electron z serwerem Vite                            |
| `npm run electron:build` | paczka Windows (portable .exe) w `release/`              |

## Sterowanie (szkielet)

Menu: Enter – start. Miasto: Esc – powrót do menu.

Tryb debug (F3): kliknij pojazd, potem cel na mapie – pojazd jedzie do najbliższego kafla drogi.
B – blokada/odblokowanie kafla drogi pod kursorem. F3 pokazuje ścieżki pojazdów i blokady.

## Pojazdy (`data/vehicles.json`)

> **Wartości startowe, do balansu.** Liczby w `data/vehicles.json` zostały dobrane na oko.

| Pole           | Znaczenie                                                          |
| -------------- | ------------------------------------------------------------------ |
| `speed`        | prędkość maksymalna w kaflach/s na drodze o `speedFactor` = 1      |
| `acceleration` | przyspieszenie w kaflach/s²                                        |
| `crew`         | liczba osób w załodze                                              |
| `capabilities` | umiejętności: `extinguish`, `rescue`, `medical`, `traffic`         |
| `cost`         | koszt zakupu (kredyty)                                             |
| `service`      | baza z mapy (`fire`, `ambulance`, `police`), z której startuje wóz |

Prędkości mnoży dodatkowo `balance.dispatch.baseVehicleSpeed`; czas postoju na miejscu przed
powrotem (tymczasowo, do czasu systemu zdarzeń) to `balance.dispatch.unitReturnDelaySec`.

## Wersja przeglądarkowa

Adres po publikacji: <https://kamil21-ki.github.io/PixelStorm/>. Publikuje ją
`.github/workflows/pages.yml` po merge do `main`; w repozytorium trzeba raz ustawić
Settings → Pages → Source: **GitHub Actions**. Inny adres: zmienna `BASE_PATH` (np. `/gra/`).

Zapisy trafiają do `localStorage` przeglądarki (`src/platform/`). Sprawdzenie opublikowanej strony:
`node scripts/web-smoke.js https://kamil21-ki.github.io/PixelStorm/`.

## Budowa .exe

`npm run electron:build` buduje portable .exe do `release/`. Budowanie na Windows 11 działa
bez dodatkowej konfiguracji. Przy błędzie uprawnień do linków symbolicznych (pobieranie
`winCodeSign`) włącz Tryb dewelopera w Windows (Ustawienia → System → Dla deweloperów) albo
uruchom terminal jako administrator, po czym ponów komendę.

`legacy/` zawiera stary prototyp (przed szkieletem); nie jest częścią builda.
