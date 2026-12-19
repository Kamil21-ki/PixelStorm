# Minigry ratownicze

## Cykl

1. Wóz dojeżdża (`unit:arrived`) -> `MinigameManager` wybiera minigrę z `balance.minigames.types`
   (`autoLaunch`, pasujące `services` i `incidentTypes`) i otwiera scenę-nakładkę.
   Kolejne przyjazdy czekają w kolejce; zamknięte zgłoszenia są pomijane.
2. Wejście: `SlowMotion.enter()` płynnie obniża `GameClock.timeScale` do `slowMotionScale`
   (czas tweenu: `minigames.slowMotionTweenMs`), emitowane `clock:timescale`. Mapa renderuje się
   w tle, wyciemniona (`minigames.dimAlpha`).
3. Timer minigry biegnie w czasie rzeczywistym (poza `GameClock`), długość z
   `minigames.types.<typ>.durationSec` (musi mieścić się w `minigameDurationSec` 15-60 s).
4. Koniec: `win()` / `lose()` z minigry, upływ czasu (kara `penalties.timeout`) albo Esc
   (porażka, kara `penalties.abort`, zawsze `outcome: failed`). Wyjście przywraca `timeScale = 1`.
5. Manager stosuje `effects` do zgłoszenia i emituje `minigame:end`.

W trakcie minigry (i oczekiwania w kolejce) zgłoszenie nie zamyka się samo po
`incidents.onSceneResolveSec`.

## Wynik

```
{ success, score (0-1), timeUsed, penalties: [{ id, points }], penaltyTotal, effects, reason }
```

## effects

| Pole                 | Znaczenie                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `outcome`            | `'success'` / `'failed'` - jak zamknąć zgłoszenie; brak = z `success`; `null` = zostaje otwarte                                          |
| `fireSuppress`       | o ile stopni obniżyć ogień zgłoszenia (`FireSystem.suppress`)                                                                            |
| `fireBoost`          | o ile stopni podnieść ogień zgłoszenia (`FireSystem.intensify`), np. zły środek gaśniczy                                                 |
| `peopleSaved`        | uratowani cywile; dopisywani do `incident.peopleSaved`, w `applied.peopleSaved`                                                          |
| `revealedAttributes` | to samo co `revealAttributes` (nazwa z wyniku skanera wideo AI); obie listy są sumowane                                                  |
| `recommendedUnits`   | zalecane służby (id) po ujawnieniu; zapis w `incident.recommendedUnits`, wiersz "Zalecane (skan AI)" w panelu                            |
| `extractionSec`      | czas wydobycia ostatniego poszkodowanego w s (`null`, gdy nie wszyscy uwolnieni); razem z `victimStates` zapis w `incident.rescueReport` |
| `victimStates`       | stan poszkodowanych `{ stable, serious, critical, dead, trapped }` (ratownictwo techniczne); zapis w `incident.rescueReport`             |
| `revealAttributes`   | id ukrytych atrybutów do ujawnienia (`incident:attribute-revealed`, `source` = typ minigry)                                              |

Zamknięcie jako `success` wymaga stanu `onScene` (wóz dojechał); debug bez zgłoszenia nic nie zmienia.

## Nowa minigra

1. Klasa dziedziczy po `MinigameBase` (wzór: `DummyMinigame`): `super(TYPE, 'Tytuł')`,
   `onStart()` buduje UI, wynik przez `win({ score, effects })` / `lose(...)`,
   postęp częściowy przez `report({ score, effects })`.
2. Dopisz klasę do `MINIGAME_SCENES` w `src/minigames/index.js`.
3. Dodaj wpis w `data/balance.json` -> `minigames.types.<typ>` (`durationSec`, `autoLaunch`,
   `services`, `incidentTypes`). Przy własnej minigrze wyłącz `autoLaunch` w `dummy`.

## Taktyczne gaszenie (`firefight`)

Start po przyjeździe wozu straży na pożar. Logika w `FirefightLogic` / `FirefightSession` (bez Phasera),
scena `FirefightMinigame`; wszystkie liczby w `balance.minigames.types.firefight` i `penalties`.
Typ ognia i liczba osób: `firefight` w szablonie zgłoszenia (`data/incidents.json`).

1. Rozpoznanie: typ ognia, intensywność, osoby zagrożone.
2. Środek (woda / piana / proszek): macierz `matrix`; `worsen > 0` = środek podsyca ogień (kara `wrongAgent`).
3. Liczba jednostek vs `requiredUnits` (z intensywności i liczby kafli): błąd w obie strony obniża wynik.
4. Akcja: strumień myszą (przytrzymanie LPM), zużycie środka, ogniska słabną; równolegle ewakuacja
   (klik wyjścia; zablokowane opóźnia i kosztuje ofiary) i zagrożenie strażaka (przycisk w limicie czasu).
   Brak decyzji w fazie 1-3 w limicie `phaseSec` wybiera domyślnie.
5. Wynik: średnia ważona `scoring.weights` (środek, jednostki, czas, uratowani, reakcja); wygrana =
   ogień zgaszony i wynik >= `winScore`. Skutki: `fireSuppress` / `fireBoost` proporcjonalne do postępu
   (skala = suma intensywności kafli zgłoszenia), `peopleSaved`. Timeout/Esc: zgłoszenie zostaje otwarte
   (timeout) z częściowymi skutkami.

`MinigameManager` przekazuje minigrze `extra: { incident, template, fireTiles }`.

## Skaner wideo AI (`videoscan`)

Start na żądanie gracza: przycisk "Skanuj obraz z kamery (AI)" w panelu zgłoszenia emituje `minigame:request`
(bez wozu na miejscu, raz na zgłoszenie). Logika w `VideoScanLogic` / `VideoScanSession` (bez Phasera), scena
`VideoScanMinigame`; liczby w `balance.minigames.types.videoscan` i `penalties` (`scan*`).

1. Scena z ukrytych atrybutów zgłoszenia (`extra.incident.hiddenAttributes`): każdy atrybut to prawdziwy obiekt
   (klasa z `attributeClasses`), do tego fałszywe alarmy (`decoys`) i pojazdy (z powagi). Deterministyczna dla ziarna.
2. Ramki AI pojawiają się w `appearWindowSec` z pewnością (%); fałszywe alarmy wyglądają jak zagrożenie.
3. Klik w ramkę + klasa: trafna na prawdziwym obiekcie ujawnia atrybut i dopisuje służbę; zła klasa = kara `scanWrong`;
   fałszywy alarm uznany za zagrożenie = `scanFalseAlarm` + blokada `falseAlarmLockSec` (traci czas);
   przeoczony prawdziwy obiekt przy zakończeniu = `scanMissed` (przy upływie czasu bez kary za przeoczenie).
4. Wynik: wykrycie (trafione/prawdziwe) i dyscyplina (błędy/obiekty) wg `scoring.weights`; skutki zawsze
   `outcome: null`, `revealedAttributes`, `recommendedUnits` (także częściowe przy timeoucie).

`MinigameManager` dodaje do `extra.incident`: `knownServices`, `hiddenAttributes` (id, name, addsService).

## Ratownictwo techniczne (`rescue`) - rozszerzenie spoza MVP

Start automatyczny po przyjeździe wozu straży na zgłoszenie `collision`. Logika w `RescueLogic` / `RescueSession`
(bez Phasera), scena `RescueMinigame`; liczby w `balance.minigames.types.rescue` i `penalties` (`rescue*`).
Parametry wraku z szablonu zgłoszenia (`rescue` w `data/incidents.json`: `vehicleTypes` (wagi), `victims`, `damage`);
bez bloku używane są wartości domyślne z balance. Geometria pojazdów (miejsca, słupki, poduszki, instalacja, akumulator,
koła, miejsca uszkodzeń) jest w `rescue.vehicles`; współrzędne 0-1, odległości w szerokościach nadwozia.

1. Rozpoznanie (`phaseSec.recon`): wybór typu pojazdu i klikanie miejsc z poszkodowanymi. Zły typ i fałszywe
   zaznaczenia = kary. Poduszki i instalację widać w kroku 3 tylko przy poprawnym typie, poszkodowanych tylko oznaczonych.
2. Zabezpieczenie (`phaseSec.safety`): odcięcie akumulatora (klik w jego miejsce; wskazówka zależy od wybranego typu)
   i podkładki pod `safety.chocksRequired` kół. Pominięcie = `rescueSafetySkipped` za każdy brak.
3. Cięcie: klik = punkt cięcia (nożyce zajęte `cut.durationSec`). Trafienie w strefę poszkodowanego / instalacji /
   poduszki = kara (`rescueCutVictim` / `rescueCutWiring` / `rescueCutAirbag`) i obrażenia; instalacja pod napięciem
   (zasilanie nieodcięte) dodatkowo `rescueLiveWire`; brak stabilizacji = `rescueUnstable` przy każdym cięciu.
   Słupek w zasięgu `cut.snapRadius` liczy się; poszkodowany jest wolny po `cut.perVictim` przeciętych słupkach z dostępem do jego miejsca.
4. Stan: uwięzieni słabną (`injury.perSec`), start zależy od powagi i zgniotu przy miejscu. Zgon kończy minigrę porażką.
5. Wynik: `scoring.weights` (rozpoznanie, zabezpieczenie, precyzja cięcia, stan uwolnionych, czas); wygrana = wszyscy
   uwolnieni żywi i wynik >= `winScore`. Skutki: `peopleSaved`, `extractionSec`, `victimStates`,
   `revealedAttributes` (`revealOnRecon` po znalezieniu poszkodowanych); wynik częściowy ma `outcome: null`.

Generator scenariusza gwarantuje rozwiązywalność (`isSolvable`); `npm run validate:data` sprawdza też dane pojazdów.

## Debug

F4 w mieście: panel z przyciskami minigier; używa zaznaczonego zgłoszenia albo fałszywych parametrów.
