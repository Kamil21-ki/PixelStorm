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

## Symulacja bota i kalibracja dyżurów (P23)

Bot `npm run sim` (`src/sim/`, parametry w `balance.json → sim`) gra strategią „najbliższa
pasująca jednostka + Zielona Fala zawsze" na prawdziwych systemach gry (bez Phasera) i z modelem
minigier. Trzy poziomy gracza (`sim.skills`): `novice`, `average`, `expert` różnią się czasem
rozpoznania, celnością w minigrach i szansą pomyłki w doborze wozu. Ziarna 1..N, więc wynik jest
powtarzalny. Przykład: `npm run sim -- --runs 100 --shift 04 --skill all --md wynik.md`;
`--set balance.sciezka=wartosc` pozwala sprawdzić zmianę bez edycji plików.

### Cele kalibracji

- Dyżury 1–2: „przeciętny" gracz zalicza prawie zawsze, a „początkujący" też (uczenie).
- Dyżur 4: „początkujący" zaliczy rzadko, „przeciętny" zalicza, ale rzadko na 3 gwiazdki,
  „ekspert" dostaje 3 gwiazdki. Trudny, ale możliwy.

### Co zmieniono

- `data/shifts/04-wieloetapowy.json`, progi gwiazdek: z `110/80/55 s` (`minSaved 3/4/5`) na
  `26/18/12 s` (`minSaved 5/6/6`). Przy starych progach reakcja bota (15–30 s) mieściła się z dużym zapasem,
  więc dyżur nie był trudny. Progi dyżurów 01–03 także zmieniono w ich plikach (`git diff`).
- `data/balance.json` (`sim`, pozostałe wartości balansu): patrz `git diff` tego commita.

### Wyniki (100 przebiegów na wiersz)

| Dyżur              | Poziom  | Zaliczone | Gwiazdki 0/1/2/3 | Śr. gwiazdki | Uratowane | Śr. reakcja [s] | Minigry wygrane |
| ------------------ | ------- | --------: | ---------------- | -----------: | --------: | --------------: | --------------: |
| 01-szkolenie       | novice  |       99% | 1/22/24/53       |         2.29 | 1.8 z 2.0 |            26.4 |             78% |
| 01-szkolenie       | average |      100% | 0/5/0/95         |         2.90 | 1.9 z 2.0 |            15.1 |             97% |
| 01-szkolenie       | expert  |      100% | 0/2/0/98         |         2.96 | 2.0 z 2.0 |             9.0 |            100% |
| 02-rutyna          | novice  |      100% | 0/6/51/43        |         2.37 | 3.5 z 4.0 |            30.8 |             77% |
| 02-rutyna          | average |      100% | 0/1/13/86        |         2.85 | 3.9 z 4.0 |            16.1 |             94% |
| 02-rutyna          | expert  |      100% | 0/0/5/95         |         2.95 | 4.0 z 4.0 |             9.7 |            100% |
| 03-centrum-biurowe | novice  |       98% | 2/13/56/29       |         2.12 | 3.2 z 4.0 |            25.6 |             63% |
| 03-centrum-biurowe | average |      100% | 0/3/22/75        |         2.72 | 3.7 z 4.0 |            14.7 |             89% |
| 03-centrum-biurowe | expert  |      100% | 0/0/6/94         |         2.94 | 4.0 z 4.0 |             8.7 |            100% |
| 04-wieloetapowy    | novice  |       35% | 65/34/1/0        |         0.36 | 6.3 z 7.0 |            30.7 |             69% |
| 04-wieloetapowy    | average |      100% | 0/32/59/9        |         1.77 | 6.8 z 7.0 |            15.9 |             93% |
| 04-wieloetapowy    | expert  |       99% | 1/0/11/88        |         2.86 | 6.9 z 7.0 |             9.3 |            100% |
| 05-tunel-przemysl  | novice  |      100% | 0/0/33/67        |         2.67 | 4.7 z 5.0 |            26.7 |             67% |
| 05-tunel-przemysl  | average |      100% | 0/0/19/81        |         2.81 | 4.8 z 5.0 |            14.4 |             81% |
| 05-tunel-przemysl  | expert  |      100% | 0/0/0/100        |         3.00 | 5.0 z 5.0 |             8.5 |            100% |

Wniosek: dyżury 1–2 osiągalne dla każdego poziomu; dyżur 4 wyraźnie trudniejszy (początkujący
zalicza rzadko, przeciętny rzadko dostaje 3 gwiazdki), a ekspert przechodzi na komplet.
Bot jest uproszczony (nie reaguje na pogodę ani nie planuje Zielonych Fal), więc wynik
traktujemy jako dolne oszacowanie dla człowieka. Zweryfikować testami na żywych graczach.
