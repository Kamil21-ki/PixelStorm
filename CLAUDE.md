# NEXUS: Smart City Command

Taktyczna gra czasu rzeczywistego, widok 2D z góry. Gracz jest dyspozytorem Zintegrowanego Centrum Zarządzania Kryzysowego inteligentnego miasta: wykrywa zagrożenia (kamery AI, czujniki, zgłoszenia), dysponuje wozami, steruje sygnalizacją ("Zielona Fala") i rozgrywa krótkie minigry ratownicze. Projekt konkursowy PixelStorm PCEiKZ, kategoria Smart City 2026/27. Cały interfejs gry jest po polsku.

## Stos
- Phaser 4 (JavaScript, ES modules, BEZ TypeScript), Vite, Electron (docelowo .exe na Windows 11)
- Mapy: Tiled (.tmj). Pathfinding: EasyStar.js. Testy: Vitest.
- Panele UI: HTML/CSS nad canvasem (style w `src/ui/theme.css`, tokeny jako zmienne CSS). Mapa i minigry: Phaser.

## Struktura
- `src/core` — EventBus, GameClock (timeScale), DataLoader, konfiguracja
- `src/world` — mapa, siatka, pathfinding, sygnalizacja świetlna
- `src/entities` — Vehicle, Incident, Camera, Sensor
- `src/systems` — dysponowanie, pożary, kamery, ocena, radio, pogoda
- `src/scenes` — Boot, Menu, Briefing, City, Minigame (overlay), Debrief, Upgrades
- `src/minigames` — jedna klasa na minigrę, dziedziczy po MinigameBase
- `src/ui` — panele HTML/CSS
- `data/*.json` — vehicles, incidents, balance, radio, upgrades, `shifts/*.json`
- `assets/` — `manifest.json` (klucz → plik), mapy, sprite'y, audio
- `electron/`, `tests/`, `docs/` (m.in. `EVENTS.md`, `map-format.md`)

## Zasady (obowiązkowe)
1. Żadnych "magicznych liczb" w kodzie. Parametry balansu (np. skrócenie czasu dojazdu przez Zieloną Falę o 40%, czas minigry 15–60 s, spowolnienie czasu) żyją w `data/balance.json`.
2. Logika gry oddzielona od renderowania: czysta logika w `src/systems` i `src/world` da się testować w Vitest bez Phasera.
3. Moduły komunikują się przez EventBus. Nazwy zdarzeń są w `docs/EVENTS.md` — nowe zdarzenie dopisz tam w tym samym commicie.
4. Grafika przez klucze z `assets/manifest.json`. Gdy pliku brakuje, generuj placeholder w kodzie (kolorowe kształty), nigdy nie blokuj pracy brakiem grafiki.
5. W UI gry nie używamy nazw handlowych (Motorola, Avigilon, VESTA, CommandCentral): nazwy generyczne po polsku (Pulpit Dowodzenia, Kamery AI, Łączność radiowa).
6. Nazwy w kodzie po angielsku, komentarze krótkie, po polsku, tylko tam, gdzie kod nie tłumaczy się sam.

## Komendy
- `npm run dev` — gra w przeglądarce
- `npm test` — testy
- `npm run lint` — ESLint i Prettier
- `npm run electron:dev` / `npm run electron:build` — okno Electron / paczka .exe
- `npm run validate:data` — walidacja plików JSON w `data/`

## Zakres MVP
2 dzielnice (centrum biurowe, dzielnica mieszkalna), 3 typy wozów (straż, karetka, policja), 2 minigry (taktyczne gaszenie, skaner wideo AI), 3–4 dyżury. Wszystko inne to rozszerzenia — nie dodawaj ich bez prośby.

## Sposób pracy
- Jeden prompt = jedna gałąź `feature/pNN-nazwa`, commity małe i opisowe po polsku lub angielsku (konsekwentnie).
- Zmieniaj tylko pliki potrzebne do zadania. Zmianę kontraktów (EventBus, format JSON, format mapy) zgłoś na końcu odpowiedzi.
- Przed zakończeniem: uruchom `npm test` i `npm run lint`. Na końcu podaj: co zrobiono, jak to uruchomić i sprawdzić, czego nie zrobiono.
