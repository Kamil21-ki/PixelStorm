# Przewodnik dla grafików

Gra działa **bez żadnych plików grafik** (kolorowe placeholdery z etykietą klucza) i z dowolnym
ich podzbiorem. Podmieniasz tylko to, co masz gotowe - nic nie trzeba zmieniać w kodzie.

## Jak dodać nowy zasób w 3 krokach

1. **Narysuj** PNG zgodnie z tabelą rozmiarów poniżej i wrzuć do `assets/sprites/`
   (np. `assets/sprites/unit.fire.png`).
2. **Wpisz w `assets/manifest.json`** w sekcji `sprites` (nowy klucz albo istniejący):
   ```json
   "unit.fire.off": {
     "file": "sprites/unit.fire.png",
     "frame": { "w": 64, "h": 64 },
     "anchor": { "x": 0.5, "y": 0.5 },
     "tiles": 1
   }
   ```
3. **Dopisz wiersz w `CREDITS.md`** (autor, źródło, czy AI) i uruchom `npm test` - test sprawdza
   manifest, istnienie pliku i wpis w CREDITS. Zobacz efekt w `npm run dev`.

Usunięcie pliku i wpisu `file` przywraca placeholder. Pole `file` ma pierwszeństwo przed klatką
atlasu o tej samej nazwie.

## Manifest (`assets/manifest.json`)

| Pole              | Znaczenie                                                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta.tilePx`     | Ile pikseli ma jeden kafel mapy (32).                                                                                                                                                       |
| `maps`            | Klucz mapy -> plik `.tmj` (patrz `docs/map-format.md`).                                                                                                                                     |
| `atlases`         | Klucz atlasu -> `image` (PNG) i `data` (JSON klatek, format Phaser „JSON hash").                                                                                                            |
| `sprites.<klucz>` | Jeden sprite. Pola poniżej.                                                                                                                                                                 |
| `…file`           | Opcjonalny osobny plik PNG (ścieżka względem `assets/`). Bez niego gra szuka klatki w atlasie.                                                                                              |
| `…atlasFrame`     | Nazwa klatki w atlasie, jeśli inna niż klucz.                                                                                                                                               |
| `…frame {w,h}`    | Oczekiwany rozmiar klatki w pikselach (całkowite). Placeholder ma ten rozmiar.                                                                                                              |
| `…anchor {x,y}`   | Punkt zaczepienia 0-1: `0.5,0.5` środek, `0.5,1` czubek pinezki (stoi na pozycji zgłoszenia).                                                                                               |
| `…tiles`          | Szerokość klatki na mapie w kaflach (wysokość z proporcji pliku, więc nic się nie zniekształca).                                                                                            |
| `…standalone`     | `true` - tylko osobny plik, bez szukania w atlasie (kafelkowane warstwy pogody).                                                                                                            |
| `…placeholder`    | Wygląd zastępczy: `shape` (`box`, `vehicle`, `pin`, `disc`, `glow`, `particle`, `rain`, `fog`), `color` (token palety lub `#rrggbb`), opcjonalnie `label`, `glyph`, `beacon`, `resolution`. |

Kolejność wyboru grafiki dla klucza: **osobny plik -> klatka atlasu -> placeholder**. Plik, którego
nie da się wczytać, też kończy jako placeholder, a w konsoli pojawia się ostrzeżenie.

## Rozmiary i format

| Zasób                        | Rozmiar klatki       | Uwagi                                                                                                                                                                                                         |
| ---------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jednostki (wozy)             | **64x64** (zalecane) | Wóz przodem **na wschód** (w prawo), wycentrowany, bryła ok. 56x28, reszta na światła. Trzy klatki stanu: `.off`, `.a`, `.b` (światła naprzemiennie). W manifeście `tiles: 1`. Obecny atlas ma starsze 32x16. |
| Pinezki zgłoszeń, kamera     | 28x36                | Czubek w dolnym środku (`anchor 0.5,1`). Rysuj **jasno/biało** - gra tonuje kolorem powagi.                                                                                                                   |
| Bazy                         | 28x28                | Środek jako zaczepienie.                                                                                                                                                                                      |
| Czujniki                     | 24x24                | `icon.sensor.warn` (żółty), `icon.sensor.alarm` (czerwony).                                                                                                                                                   |
| Odznaki powagi               | 16x16                | `icon.severity.1`-`5`, cyfra czytelna po zmniejszeniu.                                                                                                                                                        |
| Kafle terenu, dróg, budynków | 32x32                | Tylko w atlasie `nexus`; nazwy `ground.*`, `road.*`, `bld.*`.                                                                                                                                                 |
| `fx.glow`                    | 64x64                | Biała miękka plama - gra barwi ją i dodaje addytywnie.                                                                                                                                                        |
| `fx.fire`, `fx.smoke`        | 16x16                | Cząsteczki; środek jasny, brzeg przezroczysty.                                                                                                                                                                |
| `fx.rain`, `fx.fog`          | 64x64 / 128x128      | **Kafelkowalne bez szwu**, osobny plik (`standalone`).                                                                                                                                                        |

Zasady wspólne:

- **Przezroczyste PNG** (RGBA 8 bit), bez tła i bez półprzezroczystych obwódek w kolorze tła.
- **Pixel art**: bez wygładzania i skalowania ułamkowego w pliku; gra używa filtra NEAREST.
- Rozmiary parzyste, zaczepienie w pikselu całkowitym. Zostaw 1-2 px marginesu na obrys.
- Jeden spójny kierunek światła (z lewej-góry). Obrys 1 px w `#0b0f1a` (token `ink`).
- Atlas: do jednego PNG z JSON-em klatek (np. TexturePacker/Free Texture Packer, format
  „JSON hash", odstęp 2 px, bez rotacji). Nazwa klatki = klucz sprite'a. Gdy zmieniasz rozmiar klatki
  w atlasie, zaktualizuj `frame` w manifeście - test porównuje oba.

## Nazewnictwo

`kategoria.nazwa[.wariant][.stan]`, małe litery, kropki zamiast spacji, po angielsku:
`unit.fire.off`, `unit.fire.a`, `icon.pin.collision`, `icon.severity.3`, `fx.glow`,
`ground.grass.v2`, `road.avenue.m5` (liczba `m0`-`m15` = maska sąsiadów N=1, E=2, S=4, W=8).
Nazwa pliku osobnego sprite'a = klucz + `.png`.

## Język barw (paleta)

Tokeny żyją w `ICON_PALETTE` (`src/core/config.js`) i w `placeholder.color`. Barwy niosą znaczenie,
nie dekorację - nie używaj ich do czego innego.

| Znaczenie                      | Kolor                                         | Token                                                                               |
| ------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------- |
| Sygnały pojazdów (koguty)      | czerwony `#ff3b3b` / niebieski `#3b8bff`      | `signal.red`, `signal.blue`                                                         |
| Czujniki: ostrzeżenie / alarm  | żółty `#ffc857` / czerwony `#ff3b3b`          | `sensor.warn`, `sensor.alarm`                                                       |
| Wóz straży / karetka / policja | `#ff5d5d` / `#f2f5fa` / `#4da3ff`             | `vehicle.fire`, `.ambulance`, `.police`                                             |
| Auta cywilne (4 kolory)        | `#c9d1e6` / `#7fb069` / `#e0a458` / `#9b7fd1` | `civ.1` … `civ.4` (sprite'y `civ.car.1` … `civ.car.4`, 24x12 px, przodem na wschód) |
| Kamera AI i jej stożek         | niebieski `#4da3ff`                           | `camera`                                                                            |
| Powaga zgłoszenia 1-5          | zielony, limonka, żółty, pomarańcz, czerwony  | `severity.1`-`severity.5`                                                           |
| Obrys / tekst na ikonie        | `#0b0f1a`                                     | `ink`                                                                               |

Ikony zgłoszeń rozróżnia **kształt, nie tylko kolor** (czytelność dla osób z zaburzeniami widzenia
barw): pożar - trójkąt, kolizja - romb, zagrożenie - kwadrat; powaga dodatkowo jako cyfra w odznace.
Czerwień sygnałów pojazdów i czerwień czujników to ten sam odcień - rozróżnia je kształt ikony.

## Efekty i warstwy

- **Światła pojazdów**: klatki `.a`/`.b` zmieniają się co `VEHICLE_RENDER.beaconBlinkMs`, a pod wozem
  pulsuje poświata (`fx.glow`) w aktualnym kolorze sygnału (`BEACON_GLOW`).
- **Ogień i dym**: emitery cząsteczek z `fx.fire`, `fx.smoke` (`FIRE_RENDER`).
- **Stożek kamery**: zwykły - półprzezroczysty; kamera z otwartym podglądem - jaśniejszy, z grubszą
  krawędzią i pulsowaniem (`CAMERA_CONE_HIGHLIGHT`).
- **Deszcz i mgła**: przełączane warstwy ekranowe (`FX_LAYERS`). Skróty w scenie City:
  **F6** deszcz, **F7** mgła, **F8** tryb dyspozytorski. Z kodu: `eventBus.emit('fx:toggle',
{ layer: 'rain' | 'fog' | 'dispatcher', on? })`; stan zwraca `fx:changed`.
- **Tryb dyspozytorski/nocny** (F8): ciemna nakładka tłumi teren i budynki, ikony (zgłoszenia,
  wozy, kamery, bazy) zostają ponad nią w pełnym kontraście. Rysuj ikony tak, by dobrze wyglądały
  na ciemnym tle **i** na jasnym terenie.

## Czytelność przy 100% i 50% zoomu

Mapa przybliża się od 50% do 300%. Poniżej 100% ikony rosną automatycznie (do 1,6x, `ICON_ZOOM`),
więc przy 50% pinezka 28x36 ma na ekranie ok. 29 px wysokości (36 px x 0,5 x 1,6). Sprawdź swój sprite:

1. Przy 100% rozpoznajesz typ (kształt) i kolor bez przybliżania.
2. Przy 50% nadal widać sylwetkę i kierunek wozu - detale mniejsze niż 2 px znikną, nie polegaj
   na nich.
3. Kontrast z tłem terenu (ciemny zielony/szary) i z trybem dyspozytorskim (F8) jest wyraźny.
