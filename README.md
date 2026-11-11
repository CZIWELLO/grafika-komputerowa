# Wirtualne Okno

Całe zdjęcie kubka ustawione kilkanaście cm „za” ekranem. Kamerka śledzi twarz,
a obraz zmienia się tak, jakby patrzeć przez prawdziwe okno. Bez kamerki ruch głowy udaje mysz.

## Uruchomienie

```bash
npm install
npm run dev
```

Otwórz `http://localhost:5173`, zezwól na dostęp do kamerki i naciśnij `F` (pełny ekran).

## Pliki

- `docs/` — sprawozdanie wstępne z opisem projektu i etapu PoC.
- `src/main.js` — scena i kamera off-axis. Na górze są ustawienia.
- `src/faceTracker.js` — śledzenie twarzy kamerką.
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

1. **Skalowanie** — `PX_PER_CM` w `src/main.js` musi pasować do ekranu (szerokość ekranu w px / szerokość w cm).
2. **Maskowanie krawędzi** — oknem jest cały ekran, a ramą obudowa monitora.
   Zdjęcie jest powiększane tak, żeby przy ruchu głowy nigdy nie było widać jego krawędzi.
3. **Oświetlenie** — jasność zdjęcia klawiszami `+` / `-`.

Pozostałe klawisze: `F` — pełny ekran, `W` — pokaż siatkę, `C` — podgląd kamerki i wykrytych punktów, `K` — kalibracja.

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
