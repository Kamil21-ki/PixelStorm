# Notatki balansowe

## Zielona Fala (P07)

Deklaracja: Zielona Fala skraca czas dojazdu o około **40%**
(`greenWaveTimeReduction` w `data/balance.json`). Kalibracja:

```
npm run calibrate:greenwave [-- --routes 200 --seed 7 --period offPeak]
```

Skrypt symuluje na mapie testowej 200 losowych tras (baza → losowy kafel drogi,
min. 8 kafli w linii Manhattan, losowa faza świateł na starcie) dwa razy: bez
fali i z falą, na tym samym stanie świateł, i wypisuje percentyle skrócenia.
Kończy się kodem 1, gdy mediana wypada poza `greenWaveTimeReduction ±
greenWave.calibration.toleranceReduction`. Używa prawdziwych `FleetSystem`,
`TrafficModel` i `GreenWaveSystem` (krok 0,1 s), więc zmiana reguł ruchu od razu
zmienia wynik.

### Model, który kalibrujemy

- Światła: cykl A zielone → A żółte → B zielone → B żółte, offset fazy rośnie z id
  skrzyżowania. Wóz staje na środku kafla przed czerwonym i ruszy od zera.
- Korek: zatłoczenie odcinka = `districtCongestion` × `periodMultiplier[pora]` ×
  (1 ± `segmentVariation`), prędkość dzielona przez `1 + zatłoczenie`.
- Fala: zielone dla osi jazdy na `durationSec`, cooldown `cooldownSec`, limit
  `maxActive`; korek na odcinkach przylegających do skrzyżowania maleje o
  `congestionRelief`. Fala kończy się `releaseAfterPassSec` po przejeździe wozu.
- Polityka „typowego gracza" w kalibracji: klika skrzyżowania w odległości
  ≤ `activationLookaheadTiles` kafli, ale najwyżej `wavesPerRoute` (2) razy na
  trasę. Wrażliwość (te same parametry): 1 fala na trasę ≈ 16%, 3 fale ≈ 42%.

### Wynik (ziarno 7, pora `morningRush`)

| Wielkość                | Wartość                   |
| ----------------------- | ------------------------- |
| Średni czas bez fali    | 16,6 s                    |
| Średni czas z falą      | 9,6 s                     |
| P10 / **mediana** / P90 | 11,7% / **39,7%** / 67,0% |

Cel 40% ± 5 pp: **spełniony**. Stabilność: ziarna 1, 2, 3 dają 37,5% / 44,0% /
41,7%; pory `offPeak` i `eveningRush` 39,0% / 39,5%.

### Dobrane parametry

`traffic.lightCycle` 8 s zielone + 2 s żółte, `districtCongestion`
`office-center` 2,5 i `residential` 1,5, `greenWave.congestionRelief` 0,5.
Krótszy cykl i silniejsze korki niż w pierwszej wersji (12 s / 1,0 / 0,6 /
relief 1,0) obniżyły udział czekania na światłach, który dawał ~60% skrócenia.

### Do zrobienia przy kolejnych dyżurach

Pory dyżuru (`traffic.periodMultiplier`) wybiera `TrafficModel.setPeriod()`;
`CityScene` używa `traffic.defaultPeriod`, bo `data/shifts/*.json` jeszcze nie
istnieją. Po dodaniu dyżurów trzeba przepuścić kalibrację dla każdej pory.
