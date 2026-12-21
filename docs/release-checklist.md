# Lista kontrolna wydania

## Przed budową

- [ ] Gałąź zmergowana, `git status` czysty.
- [ ] `npm ci`
- [ ] `npm test`: wszystkie zielone.
- [ ] `npm run lint`: bez błędów.
- [ ] `npm run validate:data`: „Dane poprawne".
- [ ] `npm run sim -- --runs 100`: dyżury 1–2 osiągalne, dyżur 4 trudny, ale możliwy
      (zobacz `docs/balance-notes.md`).
- [ ] `npm run e2e:smoke`: „smoke: OK" (menu, dyżur 1, wysłanie jednostki).
- [ ] `npm run e2e:perf -- 30`: cel 60 FPS (zobacz `docs/performance.md`).
- [ ] Wersja w `package.json` podbita; ikona `build/icon.png` (`npm run make:icon`).

## Budowa

- [ ] `npm run electron:build`, wynik: `release/NEXUS Smart City Command-<wersja>.exe`
      (wersja przenośna, bez instalatora i bez Node).

## Test na czystym koncie Windows 11 (bez Node, zwykły użytkownik)

- [ ] Skopiuj sam plik `.exe` na pulpit, uruchom podwójnym kliknięciem.
- [ ] Jeśli SmartScreen / kontrola aplikacji ostrzega: plik nie jest podpisany certyfikatem;
      „Więcej informacji → Uruchom mimo to" albo zgoda administratora szkoły.
- [ ] Menu → dyżur 1 → wyślij jednostkę → minigra → Debrief.
- [ ] Zamknij i uruchom ponownie: kampania wczytana (zapis w `%APPDATA%`).
- [ ] Ekran „Awaria systemu" nie pojawia się; w razie awarii „Wróć do menu" zachowuje zapis.
- [ ] Narzędzia balansu (F8) niedostępne w wydaniu bez `--nexus-debug`.

## Po wydaniu

- [ ] Tag git `vX.Y.Z`, plik `.exe` dołączony do wydania.
