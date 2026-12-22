# Tryb lekcji i quiz

Menu → **Tryb lekcji** → włącz (opcjonalnie wpisz ucznia / numer stanowiska). Po każdym dyżurze
kampanii gra zadaje pytania (`balance.quiz.questionsPerShift`) dobrane do typów zdarzeń, pokazuje
wyjaśnienie i źródło, dolicza `budgetPerCorrect` za poprawną odpowiedź (przy powtórce i dyżurze
niezaliczonym: ułamek `replayFraction`). Raport CSV: w oknie trybu lekcji albo na końcu quizu.
Wyniki sesji są zapisane lokalnie na komputerze do wybrania „Nowa sesja”.

## Pytania (`data/quiz.json`)

JSON nie ma komentarzy, więc źródło każdego pytania jest w polu `source`: `doc` (klucz z
`sources`: tytuł, wydawca, adres), `where` (strona / fragment) i `quote` (cytat potwierdzający
poprawną odpowiedź). Data odczytu źródeł: pole `accessed`. Pierwsza odpowiedź w pliku jest
poprawna; gra tasuje kolejność. Po zmianach: `npm run validate:data`.

## Weryfikacja merytoryczna

Pytania opracowano na podstawie publikacji służb i instytucji, ale **nie zatwierdził ich jeszcze
ratownik ani strażak**. Przed lekcją warto dać je do przejrzenia i wpisać wynik tutaj:

| Kto (imię, funkcja) | Data | Uwagi |
| ------------------- | ---- | ----- |
|                     |      |       |
