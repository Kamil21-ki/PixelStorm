# Wydajność (P23)

Cel: 60 FPS przy 1920×1080, aktywny ogień i 3 kamery AI, na laptopie szkolnym.

## Jak mierzyć

`npm run e2e:perf -- [sekundy] [--throttle N] [--probe]` buduje grę, otwiera Electron
1920×1080, startuje dyżur 3 (6 zgłoszeń, 28 płonących kafli, 24 emitery, 3 kamery) i mierzy
klatki oraz czas faz (`update` / `render`). `--throttle N` spowalnia CPU N razy (symulacja
słabego laptopa), `--probe` po kolei wyłącza grupy obiektów, żeby wskazać wąskie gardło.

## Pomiary (maszyna deweloperska, 20 s)

| Tryb         | FPS  | śr. klatka | p95     | update | render |
| ------------ | ---- | ---------- | ------- | ------ | ------ |
| bez throttle | 60,0 | 16,7 ms    | 16,9 ms | 0,6 ms | 3,9 ms |
| throttle 2×  | 54,4 | 18,4 ms    | 33,3 ms | -      | -      |
| throttle 4×  | 25,2 | 39,7 ms    | 66,7 ms | 3,9 ms | 28 ms  |

Pomiar jest sporadycznie zaburzony przez okno Electrona (jeden przebieg 2× dał 1 FPS po
przerwaniu renderowania); wartości powyżej to powtórzone, stabilne przebiegi.

Koszt logiki jest pomijalny (`world.update` 0,04 ms, cząsteczki ognia 0,003 ms, podglądy
kamer 0,003 ms, most UI 0,02 ms na klatkę). Pathfinding i raycast kamer nie są wąskim gardłem.

## Wąskie gardło: render emiterów ognia

Sonda przy throttle 4× (render ms/klatkę): baseline 47, bez emiterów ognia 13,7, bez obiektów
Graphics 40,8, bez kafli Image 36,3, bez kontenerów 5,2. Dominuje rysowanie cząsteczek ognia
i dymu (blend ADD, wiele emiterów).

## Zastosowane limity (`src/core/config.js`, `FireRenderer`)

- Emitery z puli (`balance.fire.maxEmitters` = 24), wykorzystywane ponownie zamiast tworzenia
  i niszczenia przy każdym pożarze.
- Twardy limit żywych cząsteczek na emiter: `maxAliveFire` 30, `maxAliveSmoke`;
  częstotliwość emisji zależna od intensywności (`fireFrequencyMs`).

## Wniosek

Na maszynie deweloperskiej 60 FPS, przy 2× wolniejszym CPU ok. 54 FPS. Przy 4× wolniejszym
(~25 FPS) cel nie jest osiągnięty; dalszy zysk dałby niższy `maxAliveFire` lub mniej
emiterów. Nie sprawdzono na prawdziwym laptopie szkolnym: należy zmierzyć przed oddaniem
(`npm run e2e:perf -- 30`).
