# Format mapy miasta (Tiled `.tmj`)

Ten dokument jest **jedynym kontraktem** między mapą z Tiled a kodem gry.
Mapę, która go spełnia, można podmienić bez zmian w kodzie. Walidator to
`CityMap.fromTiled()` (`src/world/CityMap.js`). Każde naruszenie daje
komunikat ze wskazaniem pliku, warstwy, kafla lub obiektu oraz pola, np.:

```
Mapa "test-city.tmj", warstwa "roads", kafel (2, 14) [tileset "city-placeholder", id 4]: brak właściwości "speedFactor"
```

Mapę podpina się kluczem w sekcji `maps` pliku `assets/manifest.json`
(`"maps": { "map.city": "maps/test-city.tmj" }`). Pliki map leżą w `assets/maps/`.

## Ustawienia mapy

| Ustawienie Tiled    | Wymaganie                                              |
| ------------------- | ------------------------------------------------------ |
| Orientation         | `Orthogonal`                                           |
| Infinite            | wyłączone                                              |
| Tile width / height | równe (kafle kwadratowe), zalecane 32 px               |
| Tile layer format   | `CSV` (bez Base64 / kompresji)                         |
| Tileset             | **osadzony** w mapie (Map → Embed Tileset), nie `.tsj` |
| Zapis               | JSON (`.tmj`)                                          |

Współrzędne kafli: `x` w prawo, `y` w dół, od `(0, 0)` w lewym górnym rogu.

## Warstwy

Nazwy warstw są wiążące (wielkość liter ma znaczenie). Warstwy można
grupować (Group Layer), kolejność jest dowolna. Dodatkowe warstwy są
ignorowane.

### Warstwy kafelkowe

Właściwości (Custom Properties) ustawia się na **kaflach tilesetu**, nie na
komórkach mapy. Każdy kafel użyty w danej warstwie musi mieć jej wymagane
właściwości.

#### `ground` — podłoże (każda komórka wypełniona)

| Właściwość | Typ    | Wartości                  |
| ---------- | ------ | ------------------------- |
| `terrain`  | string | `grass`, `water`, `plaza` |

`water` jest nieprzejezdna (rzeka, staw).

#### `roads` — drogi (puste komórki = brak drogi)

| Właściwość    | Typ    | Wartości                                              |
| ------------- | ------ | ----------------------------------------------------- |
| `roadType`    | string | `street`, `avenue`, `bridge`                          |
| `speedFactor` | float  | > 0; mnożnik prędkości (1 = normalna, 1.3 = szybciej) |

Zasady:

- **Drogi mają szerokość 1 kafla** (kafel = oś jezdni; szerokość wizualną
  nadaje renderer).
- Droga na `water` musi mieć `roadType: bridge`.
- Każde rozwidlenie (kafel drogi z co najmniej 3 sąsiadami drogowymi, licząc
  4 kierunki) musi mieć punkt w warstwie `intersections`. Zakręty i ślepe
  końce nie wymagają oznaczenia.
- Dwie równoległe drogi nie mogą stykać się bokami (sąsiadujące kafle
  traktowane są jako połączone).

Koszt przejazdu przez kafel = `1 / speedFactor`.

#### `buildings` — budynki (puste komórki = brak budynku)

| Właściwość     | Typ    | Wartości                          |
| -------------- | ------ | --------------------------------- |
| `kind`         | string | `office`, `residential`, `public` |
| `flammability` | float  | 0–1 (podatność na pożar)          |

Budynek nie może stać na drodze ani na `water`. Budynki są nieprzejezdne.
Sąsiednie kafle tego samego `kind` renderują się jako jeden blok.

### Warstwy obiektowe

Właściwości ustawia się na obiekcie. „Punkt” to obiekt wstawiony narzędziem
Insert Point; jego kafel to kafel, w którym leży punkt.

#### `districts` — dzielnice (poligony)

| Pole / właściwość | Typ    | Opis                                            |
| ----------------- | ------ | ----------------------------------------------- |
| Name (obiektu)    | string | nazwa wyświetlana w grze, np. `Centrum biurowe` |
| `districtId`      | string | unikalny identyfikator, np. `office-center`     |

Obiekt musi być poligonem (≥ 3 wierzchołki). Kafel należy do dzielnicy,
gdy jego środek leży w poligonie. Wymagana co najmniej jedna dzielnica.
Kafle poza poligonami (np. rzeka) nie należą do żadnej dzielnicy.

#### `depots` — bazy służb (punkty)

| Pole / właściwość | Typ    | Wartości                      |
| ----------------- | ------ | ----------------------------- |
| Name              | string | nazwa, np. `Remiza straży`    |
| `service`         | string | `fire`, `ambulance`, `police` |

Punkt musi leżeć na drodze albo na kaflu przylegającym (4 kierunki) do drogi;
ten kafel drogi staje się wjazdem (`accessTile`).

#### `hospitals` — szpitale (punkty, warstwa opcjonalna)

| Pole / właściwość | Typ    | Wartości                                                     |
| ----------------- | ------ | ------------------------------------------------------------ |
| Name              | string | unikalna nazwa, np. `Szpital Miejski`                        |
| `capacity`        | int    | liczba łóżek, > 0                                            |
| `specialty`       | string | `general` (ogólny), `trauma` (urazowy), `burn` (oparzeniowy) |

Punkt musi leżeć na drodze albo na kaflu przylegającym (4 kierunki) do drogi;
ten kafel drogi staje się wjazdem (`accessTile`), jak przy `depots`.

Warstwa jest **opcjonalna**: mapa bez niej nie ma szpitali, a poszkodowani nie
wymagają transportu (ocena pomija kategorię transportu). Z szpitalami karetka
po akcji zabiera poszkodowanych i gracz wybiera szpital docelowy. Specjalizacja
decyduje o czasie leczenia i ocenie: ta sama co rodzaj obrażeń = pełne
dopasowanie, szpital ogólny = częściowe, inna specjalizacja = niedopasowanie
(dłuższe leczenie, niższa ocena). Liczby w `balance.hospitals` i `balance.scoring.transport`.

#### `cameraSlots` — miejsca na kamery AI (punkty)

Bez wymaganych właściwości. Punkt musi leżeć w granicach mapy.

#### `intersections` — skrzyżowania (punkty)

| Właściwość       | Typ | Wartości                                   |
| ---------------- | --- | ------------------------------------------ |
| `intersectionId` | int | unikalna liczba > 0 (numer w trybie debug) |

Punkt musi leżeć na kaflu drogi.

## Model logiczny (wynik wczytania)

`CityMap` udostępnia:

- `grid` (`CityGrid`): `isPassable(x, y)`, `getSpeedFactor`, `getCost`,
  `neighbors`, `toWalkableMatrix()` (format EasyStar: 0 = przejezdny).
- `intersections`: `{ id, tile, segments: [segmentId], neighbors: [intersectionId] }`.
- `segments`: `{ id, from, to, tiles, length }` — odcinek drogi między
  skrzyżowaniami; `to: null` oznacza ślepy koniec; `tiles` bez kafli
  skrzyżowań; `length` = liczba kroków od skrzyżowania do końca.
- `districts`: `{ id, name, polygon }` (polygon w pikselach), `districtAt(x, y)`.
- `depots`: `{ id, name, service, tile, accessTile }`.
- `cameraSlots`: `{ id, tile }`.
- `hospitals`: `{ id, name, capacity, specialty, tile, accessTile }` (pusta lista bez warstwy).

## Mapa testowa

`assets/maps/test-city.tmj` (40×30, kafel 32 px) ma tileset
`city-placeholder` z kaflami:

| id  | Warstwa     | Właściwości                              |
| --- | ----------- | ---------------------------------------- |
| 0   | `ground`    | `terrain: grass`                         |
| 1   | `ground`    | `terrain: water`                         |
| 2   | `ground`    | `terrain: plaza`                         |
| 3   | `roads`     | `roadType: street`, `speedFactor: 1`     |
| 4   | `roads`     | `roadType: avenue`, `speedFactor: 1.3`   |
| 5   | `roads`     | `roadType: bridge`, `speedFactor: 0.8`   |
| 6   | `buildings` | `kind: office`, `flammability: 0.4`      |
| 7   | `buildings` | `kind: residential`, `flammability: 0.7` |
| 8   | `buildings` | `kind: public`, `flammability: 0.3`      |

Warstwa `hospitals` ma dwa szpitale: `Szpital Miejski` (ogólny, 6 łóżek,
Centrum biurowe) i `Centrum Urazowe` (urazowy, 4 łóżka, Dzielnica mieszkalna).

Obraz tilesetu (`assets/tiles/city-placeholder.png`) jeszcze nie istnieje:
gra rysuje kafle zastępczo kolorami z właściwości, więc obraz nie wpływa
na logikę. Nowy tileset może mieć inne kafle i grafikę, byle właściwości
były zgodne z tym dokumentem.
