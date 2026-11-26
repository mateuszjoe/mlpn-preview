# MLPN — podgląd nowej wersji

Wersja do przeglądania i zgłaszania opinii:
**https://mateuszjoe.github.io/mlpn-preview/**

To osobne repozytorium i osobna publikacja. Strona produkcyjna **mlpn.pl**
oraz repozytorium **mateuszjoe/mlpn-website** pozostają niezależne.

## Co można sprawdzić

- Układ strony, ligi, mecze, profile, turnieje i Księgę MLPN.
- Typera, Fantasy i Quiz w trybie testowym; postęp zapisuje się w przeglądarce.
- Widok mobilny, nawigację i hiperłącza.
- Szczegóły ostatnich i nadchodzących meczów w oknie na profilu drużyny.
- Wyszukiwanie zawodników i drużyn zgłoszonych do aktualnego sezonu.
- Edycję nazwy, zdjęcia i swojej drużyny w oknie konta oraz pasek najbliższego meczu.

Dane ligi są odczytywane publicznie. Podgląd nie pozwala zapisać zmian do tabel ligi,
wysłać formularza lub zmienić wyników. Logowanie Google/Facebook może używać
istniejących kont MLPN, ale sesja ma oddzielny klucz `mlpn-preview:member-auth`,
nie udostępnia panelu administracyjnego i nie trafia do klienta odczytującego dane ligi.
Profil zapisuje wyłącznie własne preferencje `mlpn_preview_team_id`,
`mlpn_preview_display_name`, `mlpn_preview_avatar_source` i `mlpn_preview_avatar_path`.
Oryginalne dane Google/Facebook oraz role kont pozostają bez zmian.
Zdjęcie z pliku jest kadrowane do kwadratu i zmniejszane do maksymalnie 256×256 px
oraz 64 KiB przed wysłaniem. Osobny bucket `mlpn-preview-avatars` przyjmuje tylko
WebP/JPEG do 64 KiB; reguły Storage pozwalają użytkownikowi dodawać i usuwać tylko
pliki w jego katalogu UUID. Nowy plik ma unikalny adres, a poprzedni jest usuwany
dopiero po zapisaniu nowej preferencji. Klient konta blokuje dostęp do innych bucketów
oraz API danych ligi. Bucket utworzono migracją `add_isolated_mlpn_preview_avatars`;
publikacja frontendu nie wykonuje migracji.
Rankingi gier są testowe i nie stanowią wspólnej rywalizacji między przeglądarkami.

## Symulacja sezonu

Podgląd pokazuje początek **1 października 2026 w strefie Europe/Warsaw**.
Włącza ją `REACT_APP_SIMULATION_DATE=2026-10-01`, wyłącznie razem z
`REACT_APP_REVIEW_PREVIEW=true`. Usunięcie tej zmiennej i ponowny build przywracają
bieżące dane. To symulacja z zachowanych protokołów, nie kopia bazy z tamtego dnia.

Wyniki od 1 października są ukryte; tabele i statystyki są przeliczane z wcześniejszych
meczów. Zakończenie sezonu i końcowe wyróżnienia 2026 nie są pokazywane.
Księga obejmuje zakończone sezony do 2025. Gry używają osobnego zapisu przeglądarki;
typer ma edytowalny, testowy zestaw pięciu najbliższych spotkań z jednym hitem.
Zegar logowania i 60-sekundowe odliczanie quizu nadal działają w czasie rzeczywistym.
Symulacja nie zapisuje wyników ani statystyk do bazy.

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

## Uruchomienie logowania

Google i Facebook są już skonfigurowane w projekcie Supabase MLPN. Do użycia ich
w podglądzie trzeba dopisać dokładny adres w Authentication → URL Configuration →
Redirect URLs: `https://mateuszjoe.github.io/mlpn-preview/auth/callback`.
Zachowaj obecny Site URL oraz wszystkie dotychczasowe adresy powrotu.

Po weryfikacji powrotu OAuth ustaw w sekretach **tego repozytorium**
`REACT_APP_MEMBER_SUPABASE_URL` oraz `REACT_APP_MEMBER_SUPABASE_PUBLISHABLE_KEY`
(wyłącznie publiczny klucz `sb_publishable_…`) i uruchom workflow podglądu.
Bez tej konfiguracji przyciski logowania pozostają nieaktywne i pokazują informację
o niedostępności. Nie wpisuj sekretów aplikacji Google/Facebook do kodu ani zmiennych Reacta.

Do lokalnego logowania można oddzielnie dopisać dokładny adres
`http://127.0.0.1:4198/mlpn-preview/auth/callback`. Bez wildcardów dla całej domeny GitHub Pages.
