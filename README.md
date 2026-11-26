# MLPN — podgląd nowej wersji

Wersja do przeglądania i zgłaszania opinii:
**https://mateuszjoe.github.io/mlpn-preview/**

To osobne repozytorium i osobna publikacja. Strona produkcyjna **mlpn.pl**
oraz repozytorium **mateuszjoe/mlpn-website** pozostają niezależne.

## Co można sprawdzić

- Układ strony, ligi, mecze, profile, turnieje i Księgę MLPN.
- Typera, Fantasy i Quiz w trybie testowym; postęp zapisuje się w przeglądarce.
- Widok mobilny, nawigację i hiperłącza.

Dane ligi są odczytywane publicznie. Podgląd nie pozwala zalogować się do
produkcyjnych kont ani zapisać zmian do bazy, wysłać formularza lub zmienić wyników.
Rankingi gier są testowe i nie stanowią wspólnej rywalizacji między przeglądarkami.

## Lokalne uruchomienie

1. `npm ci`
2. Skopiuj `.env.example` do `.env.local` i wpisz wyłącznie publiczny klucz
   `anon`/`publishable` oraz URL projektu. Nigdy nie używaj klucza `service_role`.
3. `npm start`

`npm test -- --watchAll=false --runInBand` uruchamia testy.
`npm run build` tworzy pliki statyczne w `build/`.

## Publikacja

Workflow `preview-pages.yml` działa wyłącznie w `mateuszjoe/mlpn-preview`.
Buduje podgląd z `REACT_APP_REVIEW_PREVIEW=true` i publikuje przez GitHub Pages.
W repozytorium skonfigurowane są dwa sekrety: `REACT_APP_SUPABASE_URL` oraz
`REACT_APP_SUPABASE_ANON_KEY` (publiczny klucz aplikacji, bez uprawnień administratora).

Nie dodawaj pliku `CNAME`, domeny `mlpn.pl`, skryptów zmieniających bazę ani
konfiguracji wdrożenia ze starego projektu. Ten projekt nie posiada jego historii Git,
zdalnego repozytorium, sekretów administracyjnych ani automatyzacji operacyjnych.

Strona ma `noindex`. Jej adres można przesyłać do oceny, ale nie jest chroniony hasłem.
