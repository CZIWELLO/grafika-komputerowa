import * as THREE from 'three';
import { SparkRenderer } from '@sparkjsdev/spark';
import { startFaceTracking } from './faceTracker.js';
import { createPhotoScene } from './photoScene.js';
import { createSplatScene } from './splatScene.js';
import { createSmoother } from './smoothing.js';

// ===== USTAWIENIA — wszystko, co warto zmieniać, jest tutaj =====

const params = new URLSearchParams(location.search);

// Szerokość świecącej części ekranu [cm] — zmierz linijką. Domyślnie MacBook 13,3" (28,6 cm).
// Na innym ekranie / projektorze podaj ją w adresie: http://localhost:5173/?ekran=52.7
const SCREEN_WIDTH_CM = Number(params.get('ekran') ?? 28.6);
// Ile pikseli ma 1 cm (screen.width = szerokość ekranu w px, taka sama jak okna na pełnym ekranie).
const PX_PER_CM = screen.width / SCREEN_WIDTH_CM;

const EYE_DISTANCE = 60; // domyślna odległość oka od ekranu [cm] (gdy nie widać twarzy)

// Zakres ruchu oka [cm]. Dalej niż to oko „nie wyjdzie”, żeby nie było widać krawędzi zdjęcia.
// Im mniejszy zakres, tym mniej trzeba powiększać zdjęcie → tym mniejszy kubek.
const MOVE_X = 8;
const MOVE_Y = 5;
const MIN_Z = 50;
const MAX_Z = 120;

// Etap 1: zdjęcie z mapą głębi.
const PHOTO_DEPTH = 20; // jak daleko za ekranem stoi tył zdjęcia (ściana) [cm]
const RELIEF = 15; // o ile cm mapa głębi wypycha do przodu najbliższe miejsca (białe)

// Etap 3: Gaussian Splatting. Inny plik można podać w adresie: http://localhost:5173/?splat=<adres pliku>
const SPLAT_URL = params.get('splat') ?? '/mug.spz';
const SPLAT_SCALE = 100; // Scaniverse zapisuje w metrach → ×100 = centymetry (prawdziwy rozmiar)
const SPLAT_ORIGIN = new THREE.Vector3(0.02, -0.02, 0); // blat pod środkiem kubka w pliku skanu [m]
const SPLAT_POSITION = new THREE.Vector3(0, -8, -20); // gdzie w scenie stoi kubek [cm] (z < 0 = za ekranem)
// Obrót skanu [°]; x = 180, jeśli kubek stoi do góry nogami. Przy y = 0 widać stronę kubka, która w skanie
// wyszła najlepiej (inne strony, np. z uchem przy y = 100, są bardziej rozmyte).
const SPLAT_ROTATION = { x: 0, y: 0 };
// O ile cm wyżej niż środek ekranu są oczy w pozycji neutralnej (po K) — kubek oglądamy trochę z góry,
// jak na biurku. Tylko dla skanu 3D; zdjęcie zostało zrobione na wprost, więc dla niego zostaje 0.
const EYE_HEIGHT = 12;
// Pudełko w pliku skanu [m]: splaty poza nim są ukrywane (skan ma „śmieci” nawet 150 m dalej).
const SPLAT_CROP = {
  min: new THREE.Vector3(-0.3, -0.1, -0.3),
  max: new THREE.Vector3(0.3, 0.3, 0.3),
};

// Wygładzanie drgań głowy (src/smoothing.js). Odległość (z) drga najbardziej, więc wygładzamy ją mocniej.
const SMOOTH_XY = 1.0; // [Hz] mniej = gładziej, ale z większym opóźnieniem
const SMOOTH_Z = 0.5;
const SMOOTH_BETA = 0.1; // więcej = szybsze nadążanie przy szybkim ruchu

let brightness = 1.0; // oświetlenie: zmieniaj klawiszami + i -
// 1.0 = oryginalne kolory

// ================================================================

const canvas = document.getElementById('view');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(devicePixelRatio);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera();
scene.add(new SparkRenderer({ renderer })); // rysuje splaty razem z resztą sceny

// Oko obserwatora w cm. Środek ekranu to (0, 0, 0), ekran leży w płaszczyźnie z = 0.
const eye = new THREE.Vector3(0, 0, EYE_DISTANCE);
const target = eye.clone();

let winW = innerWidth / PX_PER_CM; // rozmiar okna = cały ekran [cm]
let winH = innerHeight / PX_PER_CM;

const photoScene = createPhotoScene(scene, { depth: PHOTO_DEPTH, relief: RELIEF });
let splatScene = null; // powstaje tylko, jeśli plik ze splatem istnieje

// Klawisz P przełącza zdjęcie ↔ splat.
function showSplat(on) {
  photoScene.group.visible = !on;
  if (splatScene) splatScene.group.visible = on;
}

// Sprawdzamy, czy plik ze splatem istnieje (bez niego zostaje zdjęcie).
fetch(SPLAT_URL, { method: 'HEAD' }).then((res) => {
  const isHtml = (res.headers.get('content-type') ?? '').includes('text/html'); // Vite zwraca stronę zamiast 404
  if (!res.ok || isHtml) {
    console.info(`Brak pliku ${SPLAT_URL} — pokazuję zdjęcie.`);
    return;
  }
  splatScene = createSplatScene(scene, {
    url: SPLAT_URL,
    scale: SPLAT_SCALE,
    origin: SPLAT_ORIGIN,
    position: SPLAT_POSITION,
    rotation: SPLAT_ROTATION,
    crop: SPLAT_CROP,
  });
  showSplat(true);
});

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  winW = innerWidth / PX_PER_CM;
  winH = innerHeight / PX_PER_CM;
  photoScene.fit({ winW, winH, minZ: MIN_Z, moveX: MOVE_X, moveY: MOVE_Y });
}
window.addEventListener('resize', resize);
resize();

// Projekcja off-axis: kamera stoi w miejscu oka, a jej ostrosłup widzenia
// przechodzi dokładnie przez krawędzie ekranu (nawet gdy oko nie jest na środku).
function updateCamera() {
  const near = 1;
  const s = near / eye.z;
  const y = eye.y + (splatScene?.group.visible ? EYE_HEIGHT : 0); // oczy nad środkiem ekranu
  camera.position.set(eye.x, y, eye.z);
  camera.projectionMatrix.makePerspective(
    (-winW / 2 - eye.x) * s, // lewo
    (winW / 2 - eye.x) * s, // prawo
    (winH / 2 - y) * s, // góra
    (-winH / 2 - y) * s, // dół
    near,
    1000,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Śledzenie twarzy: pozycja oka pochodzi z kamerki.
let tracker = null;
let faceVisible = false;
let lastFace = null; // ostatnia pozycja oczu z kamerki (przed poprawkami)

// Kalibracja. Wysokość oczu liczymy względem pozycji „neutralnej” (ustawia się sama przy pierwszym
// wykryciu twarzy i klawiszem K), bo kamerka jest nad ekranem, a zakres ruchu w pionie jest mały.
let neutralY = null;
let distanceScale = 1; // poprawka odległości — K zakłada, że siedzisz EYE_DISTANCE cm od ekranu

// Osobny filtr dla każdej współrzędnej; po zniknięciu twarzy tworzymy nowe (start od zera).
let smoothX, smoothY, smoothZ;
function resetSmoothing() {
  smoothX = createSmoother(SMOOTH_XY, SMOOTH_BETA);
  smoothY = createSmoother(SMOOTH_XY, SMOOTH_BETA);
  smoothZ = createSmoother(SMOOTH_Z, SMOOTH_BETA);
}
resetSmoothing();

startFaceTracking((face) => {
  if (!face) {
    if (faceVisible) target.set(0, 0, EYE_DISTANCE); // twarz zniknęła → oko wraca na środek
    faceVisible = false;
    resetSmoothing();
    return;
  }
  faceVisible = true;
  lastFace = face;
  if (neutralY === null) neutralY = face.y;
  const t = performance.now() / 1000; // czas [s]
  target.set(
    clamp(smoothX(face.x, t), -MOVE_X, MOVE_X),
    clamp(smoothY(face.y, t) - neutralY, -MOVE_Y, MOVE_Y),
    clamp(smoothZ(face.z, t) * distanceScale, MIN_Z, MAX_Z),
  );
})
  .then((t) => (tracker = t))
  .catch((err) => console.warn('Kamerka niedostępna — sterowanie myszą.', err));

// Mysz udaje ruch głowy, gdy kamerka nie widzi twarzy (albo nie ma kamerki).
window.addEventListener('mousemove', (e) => {
  if (faceVisible) return;
  target.x = ((e.clientX / innerWidth) * 2 - 1) * MOVE_X;
  target.y = -((e.clientY / innerHeight) * 2 - 1) * MOVE_Y;
});

window.addEventListener('keydown', (e) => {
  if (e.key === '+' || e.key === '=') brightness = Math.min(2, brightness + 0.05);
  if (e.key === '-') brightness = Math.max(0, brightness - 0.05);
  if (e.key === 'f') document.documentElement.requestFullscreen();
  if (e.key === 'w') photoScene.toggleWireframe(); // pokaż siatkę zdjęcia
  if (e.key === 'p') showSplat(!splatScene?.group.visible); // zdjęcie ↔ splat
  if (e.key === 'ArrowRight') splatScene?.turn(90); // obejrzyj kubek z kolejnej strony
  if (e.key === 'ArrowLeft') splatScene?.turn(-90);
  if (e.key === 'c') tracker?.togglePreview(); // podgląd kamerki
  if (e.key === 'k' && lastFace) {
    // Kalibracja: siedzę prosto, EYE_DISTANCE cm od ekranu.
    neutralY = lastFace.y;
    distanceScale = EYE_DISTANCE / lastFace.z;
    console.log(`Kalibracja: wysokość oczu ${neutralY.toFixed(1)} cm, poprawka odległości ×${distanceScale.toFixed(2)}`);
  }
});

function frame() {
  // Twarz jest już wygładzona filtrem, więc oko dogania ją szybko (kamerka daje ~30 klatek/s, ekran 60+).
  // Mysz i powrót na środek — wolniej, dla płynności.
  eye.lerp(target, faceVisible ? 0.5 : 0.1);
  photoScene.setBrightness(brightness);
  splatScene?.setBrightness(brightness);
  splatScene?.update();
  updateCamera();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
