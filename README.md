# Wirtualne Okno

Kubek ustawiony kilkanaście cm „za” ekranem — jako zdjęcie z mapą głębi albo jako prawdziwy skan 3D
(Gaussian Splatting). Kamerka śledzi twarz, a obraz zmienia się tak, jakby patrzeć przez prawdziwe okno.
Bez kamerki ruch głowy udaje mysz.

## Uruchomienie

```bash
npm install
npm run dev
```

Otwórz `http://localhost:5173`, zezwól na dostęp do kamerki i naciśnij `F` (pełny ekran).

## Pliki

- `docs/` — sprawozdanie wstępne z opisem projektu i etapu PoC.
- `src/main.js` — kamera off-axis, śledzenie, klawisze. Na górze są ustawienia.
- `src/faceTracker.js` — śledzenie twarzy kamerką.
- `src/smoothing.js` — wygładzanie drgań pozycji głowy (filtr One Euro).
- `src/photoScene.js` — zdjęcie z mapą głębi (etap 1).
- `src/splatScene.js` — kubek jako Gaussian Splatting (etap 3).
- `public/mug.spz` — skan kubka (jeśli go nie ma, pokazywane jest zdjęcie).
- `index.html` — strona z jednym canvasem na cały ekran.
- `public/mug.png` — zdjęcie. Z iPhone'a (HEIC) konwertuje się poleceniem:
  ```bash
  sips -s format png -Z 2048 public/mug.HEIC --out public/mug.png
  ```
  Pliki `.HEIC` nie trafiają do repozytorium (`.gitignore`), bo zawierają m.in. lokalizację GPS.
- `public/depth.png` — mapa głębi tego zdjęcia (jasne = blisko, ciemne = daleko). iPhone zapisuje ją
  w pliku HEIC; wyciąga się ją poleceniem:
  ```bash
  swift tools/depth-from-heic.swift public/mug.HEIC public/depth.png
  ```
  Dla zdjęcia bez głębi można ją wygenerować modelem AI (np. demo *Depth Anything V2* na Hugging Face).

## Co sprawdzamy (z sprawozdania)

1. **Skalowanie** — program musi znać prawdziwą szerokość ekranu. Zmierz linijką świecącą część ekranu
   i ustaw `SCREEN_WIDTH_CM` w `src/main.js` (domyślnie 28,6 cm — MacBook 13,3") albo podaj ją w adresie,
   np. `http://localhost:5173/?ekran=52.7` (przydatne przy innym monitorze lub projektorze).
   Liczbę pikseli program bierze sam z `screen.width`, więc ustawienie skalowania w macOS nie ma znaczenia.
2. **Maskowanie krawędzi** — oknem jest cały ekran, a ramą obudowa monitora.
   Zdjęcie jest powiększane tak, żeby przy ruchu głowy nigdy nie było widać jego krawędzi.
3. **Oświetlenie** — jasność zdjęcia klawiszami `+` / `-`.

Pozostałe klawisze: `F` — pełny ekran, `P` — zdjęcie ↔ skan 3D, `←` / `→` — obróć kubek o 90° (obejrzyj go
z boku i od tyłu), `W` — pokaż siatkę zdjęcia,
`C` — podgląd kamerki i wykrytych punktów, `K` — kalibracja.

## Gaussian Splatting

Skan 3D kubka zapisany jako miliony małych, półprzezroczystych i kolorowych elips w przestrzeni
(„splatów”). Program dopasował je tak, żeby oglądane z dowolnej strony dawały obraz jak na nagraniu.
W przeciwieństwie do zdjęcia z mapą głębi to prawdziwe 3D: przy ruchu głowy widać inną stronę kubka,
a krawędzie (np. ucho) się nie rozciągają. Rysuje je biblioteka **Spark** (`@sparkjsdev/spark`) —
splat to zwykły obiekt Three.js, więc działa z naszą kamerą off-axis bez zmian.

**Jak nagrać kubek:**

1. Zainstaluj na iPhonie darmową aplikację **Scaniverse** i wybierz tryb *Splat*.
2. Postaw kubek na stole przy dobrym, równym świetle, na matowym tle.
3. Obejdź kubek dookoła 2–3 razy, na różnych wysokościach (z boku, trochę z góry). Ruszaj się powoli.
4. W aplikacji przytnij skan do kubka z kawałkiem blatu.
5. Wyeksportuj w formacie **SPZ** i wrzuć plik jako `public/mug.spz`.

Scaniverse zapisuje skan w prawdziwych metrach, więc `SPLAT_SCALE = 100` daje kubek w prawdziwym rozmiarze (cm).
`SPLAT_ORIGIN` to punkt na blacie pod kubkiem we współrzędnych pliku, a `SPLAT_POSITION` — miejsce w scenie,
w którym ma się znaleźć (20 cm za ekranem). Przy nowym skanie trzeba poprawić `SPLAT_ORIGIN`,
a jeśli kubek stoi do góry nogami — ustawić `SPLAT_ROTATION.x = 180`. `SPLAT_ROTATION.y` obraca kubek
wokół pionowej osi — zostawiamy 0, bo od tej strony skan wyszedł najostrzej (bok z uchem jest rozmyty).

**Obracanie (`←` / `→`):** kubek płynnie obraca się o 90° wokół własnej osi, razem z blatem i tłem.
To, co po obrocie stanęłoby przed kubkiem i wystaje ponad blat (np. pluszak, który był za kubkiem),
jest ukrywane — inaczej zasłaniałoby widok.

`EYE_HEIGHT` (12 cm) podnosi oczy w pozycji neutralnej ponad środek ekranu, więc kubek oglądamy trochę z góry —
tak jak kubek stojący na biurku. Działa tylko dla skanu 3D; zdjęcie zostało zrobione na wprost.

Skan z telefonu zawiera pojedyncze „śmieci” — splaty nawet 150 m od kubka, które migały na krawędziach ekranu.
`SPLAT_CROP` to pudełko (w metrach, we współrzędnych pliku): wszystko poza nim dostaje przezroczystość 0
(w naszym skanie to ok. 51 tys. z 225 tys. splatów).
Dowolny inny splat można obejrzeć bez podmieniania pliku, np.:
`http://localhost:5173/?splat=https://sparkjs.dev/assets/splats/butterfly.spz`.

## Śledzenie twarzy

Biblioteka MediaPipe (`@mediapipe/tasks-vision`, zadanie *Face Landmarker*) znajduje na każdej klatce
z kamerki 478 punktów twarzy. Z 33 z nich (boki i grzbiet nosa, kąciki oczu, policzki, żuchwa, czoło —
lista `POSE_POINTS` w `src/faceTracker.js`) dopasowuje model głowy w prawdziwych centymetrach i zwraca
**macierz 4 × 4: gdzie jest głowa i jak jest obrócona**. Klawisz `C` pokazuje podgląd: szare kropki to wszystkie
punkty, zielone — te 33, z których liczona jest pozycja; pod spodem pozycja oczu w cm.

**Obracanie głową nie zmienia obrazu.** Przez prawdziwe okno widok zależy tylko od tego, *gdzie* są oczy,
a nie w którą stronę patrzymy. Dlatego nie bierzemy oczu bezpośrednio z macierzy (przy obrocie by się przesuwały),
tylko:

1. liczymy **środek głowy** (`PIVOT`, ok. 8 cm za oczami) — przy samym obracaniu głową on stoi w miejscu,
2. dodajemy do niego stałe przesunięcie do oczu „jak przy patrzeniu prosto” (`EYES − PIVOT`), bez obrotu.

Ruch głowy w bok, w górę/dół i do przodu/do tyłu zmienia obraz; kręcenie i kiwanie głową — prawie wcale.

**Kalibracja (`K`):** usiądź prosto, 60 cm od ekranu (zmierz miarką) i naciśnij `K`. Ta pozycja staje się
„neutralna” (obraz wtedy patrzy prosto), a odległość jest poprawiana tak, żeby wychodziło 60 cm.
Bez kalibracji pozycją neutralną jest miejsce, w którym kamerka pierwszy raz zobaczy twarz.

**Rozmiar kubka:** zdjęcie musi zakryć ekran z zapasem na ruch głowy (`MOVE_X`, `MOVE_Y`, `MIN_Z`).
Mniejszy zakres ruchu = mniejszy zapas = mniejszy kubek; dalej niż ten zakres obraz przestaje podążać za głową.

**Wygładzanie drgań:** MediaPipe podaje pozycję z dokładnością ok. ±0,3 cm, więc nawet przy nieruchomej głowie
obraz lekko drżał. Pozycja przechodzi przez filtr *One Euro* (`src/smoothing.js`): gdy głowa prawie stoi,
filtr mocno wygładza, a przy szybkim ruchu prawie wcale, dzięki czemu obraz nie zostaje w tyle.
Siłę ustawiają `SMOOTH_XY`, `SMOOTH_Z` (mniej = gładziej) i `SMOOTH_BETA` (więcej = szybsze nadążanie).
Jeśli obraz nadal drży — zmniejsz `SMOOTH_XY`/`SMOOTH_Z`; jeśli „płynie” za głową — zwiększ `SMOOTH_BETA`.

Gdy kamerka nie widzi twarzy, oko wraca na środek i znów działa mysz.
Obraz z kamerki jest analizowany w przeglądarce i nigdzie nie jest wysyłany; z internetu pobierany jest
tylko kod biblioteki i model (CDN jsdelivr i Google).

## Jak to działa

Wszystko liczymy w centymetrach. Ekran (okno) leży w `z = 0`, zdjęcie w `z = -PHOTO_DEPTH`, oko w `z = EYE_DISTANCE`.
Kamera stoi w miejscu oka, a jej ostrosłup widzenia jest „przyklejony” do krawędzi okna
(projekcja off-axis, funkcja `updateCamera`). Gdy oko się przesuwa, ostrosłup robi się niesymetryczny —
dokładnie tak, jak wygląda widok przez prawdziwe okno.

Zdjęcie nie jest płaskie: to siatka 256 × 192 punktów, którą `displacementMap` wypycha do przodu
według mapy głębi (białe miejsca o `RELIEF` cm). Dzięki temu przy ruchu głowy blat, kubek i ściana
przesuwają się o różne odległości (paralaksa). Klawisz `W` pokazuje tę siatkę. Na krawędziach kubka
zdjęcie się rozciąga, bo to wciąż jedna ciągła powierzchnia — to znane ograniczenie tej metody.
