# Audio i łączność radiowa

- `src/systems/AudioManager.js` - szyny `sfx`, `radio`, `ambient`, `ui` (osobna głośność + `master` i wyciszenie, zapis w localStorage przez `AudioSettings`). `AudioContext` powstaje po pierwszej interakcji (pointerdown / keydown).
- Dźwięk po kluczu: plik z `assets/manifest.json` (sekcja `audio`, pliki w `assets/audio/`), a gdy go brak - synteza WebAudio wg `data/balance.json` -> `audio.sounds` (tony: `type`, `freq`, `endFreq`, `at`, `dur`, `gain`, opcjonalnie `filter`; `repeat`/`period`, `cooldownSec`).
- Ambient (`audio.ambient`): szum serwerowni (klucz pliku `ambient.room` zastępuje syntezę), napięcie, puls i odległy alarm. Intensywność 0-1 z `ui:snapshot` (`audio.intensity`: wagi powagi, współczynniki stanu - jednostka na miejscu uspokaja, szybkie narastanie, wolne opadanie).
- Dźwięki wyzwalane zdarzeniami: `audio.events` (zdarzenie, dźwięk, `match`, `minSeverity`).
- `data/radio.json`: tematy (`event`, opcjonalne `match`, `from`, `priority`, `beep`, `variants`) ze zmiennymi `{unit}`, `{location}`, `{incidentType}`, `{incident}`, `{eta}`. Wariant losowany bez powtórzenia poprzedniego. Temat `approaching` jest syntetyczny (jednostka `enRoute` z ETA <= `audio.radio.approachEtaSec`).
- Lektor (`RadioVoice`, Web Speech API, pl-PL) czyta każdy `radio:message`; włączany w panelu "Dźwięk" na pasku górnym.
- Pliki w `assets/audio/` (ui-click, radio-roger, siren, alarm, ambient-room) to własna synteza (CC0), bez wymaganej atrybucji; odzwierciedlają dźwięki z `audio.sounds`. Siren i alarm mają w pliku wszystkie powtórzenia (plik gra raz).
- Własne pliki: wrzuć `assets/audio/<nazwa>.ogg` zgodnie ze ścieżką w manifeście.
