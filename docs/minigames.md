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

| Pole               | Znaczenie                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `outcome`          | `'success'` / `'failed'` - jak zamknąć zgłoszenie; brak = z `success`; `null` = zostaje otwarte |
| `fireSuppress`     | o ile stopni obniżyć ogień zgłoszenia (`FireSystem.suppress`)                                   |
| `fireBoost`        | o ile stopni podnieść ogień zgłoszenia (`FireSystem.intensify`), np. zły środek gaśniczy        |
| `peopleSaved`      | uratowani cywile; dopisywani do `incident.peopleSaved`, w `applied.peopleSaved`                 |
| `revealAttributes` | id ukrytych atrybutów do ujawnienia (`incident:attribute-revealed`, `source` = typ minigry)     |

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

## Debug

F4 w mieście: panel z przyciskami minigier; używa zaznaczonego zgłoszenia albo fałszywych parametrów.
