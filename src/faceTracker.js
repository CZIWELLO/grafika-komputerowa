import * as THREE from 'three';
import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';

// Z internetu pobierany jest tylko kod (WASM) i model sieci neuronowej.
// Obraz z kamery jest analizowany w przeglądarce i nigdzie nie jest wysyłany.
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Punkty w modelu głowy MediaPipe [cm]: x w prawo, y w górę, z do przodu (nos ma z ≈ 7,5).
const EYES = new THREE.Vector3(0, 2.6, 3.5); // środek między oczami
const PIVOT = new THREE.Vector3(0, 0, -5); // punkt, wokół którego obraca się głowa (środek głowy)

// 33 punkty twarzy (numery z siatki MediaPipe), z których liczona jest pozycja i obrót głowy:
// boki i grzbiet nosa, kąciki oczu, policzki, żuchwa, czoło.
export const POSE_POINTS = [
  4, 6, 10, 33, 54, 67, 117, 119, 121, 127, 129, 132, 133, 136, 143, 147, 198, 205, 263, 284, 297, 346, 348,
  350, 356, 358, 361, 362, 365, 372, 376, 420, 425,
];

// Włącza kamerkę i co klatkę wywołuje onFace({ x, y, z }) — pozycję oczu w cm względem kamerki
// (x w prawo, y w górę, z = odległość) — albo onFace(null), gdy nie ma twarzy.
export async function startFaceTracking(onFace) {
  // Podgląd kamerki (klawisz C): lustrzane wideo + punkty twarzy + liczby.
  const preview = document.createElement('div');
  preview.id = 'camera';
  preview.hidden = true;
  const video = document.createElement('video');
  const dots = document.createElement('canvas');
  const label = document.createElement('p');
  preview.append(video, dots, label);
  document.body.append(preview);

  video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
  video.muted = true;
  video.playsInline = true;
  await video.play();
  dots.width = video.videoWidth;
  dots.height = video.videoHeight;
  const g = dots.getContext('2d');

  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const landmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFacialTransformationMatrixes: true, // pozycja i obrót głowy jako macierz 4 × 4 (w cm)
  });

  const pose = new THREE.Matrix4();
  const eyes = new THREE.Vector3();
  let lastTime = -1;

  function loop() {
    // Analizujemy tylko nowe klatki z kamerki (kamera ma ~30 fps, ekran często 60+).
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const result = landmarker.detectForVideo(video, performance.now());
      const matrix = result.facialTransformationMatrixes[0];
      g.clearRect(0, 0, dots.width, dots.height);

      if (!matrix) {
        onFace(null);
        label.textContent = 'brak twarzy';
      } else {
        // Macierz przenosi punkty z modelu głowy do układu kamery (obrót + przesunięcie).
        pose.fromArray(matrix.data);
        // Środek głowy w układzie kamery — nie przesuwa się, gdy tylko obracamy głową.
        eyes.copy(PIVOT).applyMatrix4(pose);
        // Oczy = środek głowy + stałe przesunięcie „jak przy patrzeniu prosto” (bez obrotu).
        eyes.add(EYES).sub(PIVOT);

        // Kamera MediaPipe patrzy wzdłuż −z i widzi nas jak lustro, stąd minusy.
        const face = { x: -eyes.x, y: eyes.y, z: Math.abs(eyes.z) };
        onFace(face);

        if (!preview.hidden) {
          drawPoints(g, result.faceLandmarks[0], dots.width, dots.height);
          label.textContent = `oczy: x ${face.x.toFixed(1)}  y ${face.y.toFixed(1)}  z ${face.z.toFixed(1)} cm`;
        }
      }
    }
    requestAnimationFrame(loop);
  }
  loop();

  return {
    togglePreview() {
      preview.hidden = !preview.hidden;
    },
  };
}

// Szare kropki: wszystkie 478 punktów twarzy. Zielone: 33 punkty, z których liczona jest pozycja głowy.
function drawPoints(g, landmarks, W, H) {
  g.fillStyle = 'rgba(255,255,255,0.5)';
  for (const p of landmarks) g.fillRect(p.x * W - 1, p.y * H - 1, 2, 2);
  g.fillStyle = '#2f2';
  for (const i of POSE_POINTS) {
    g.beginPath();
    g.arc(landmarks[i].x * W, landmarks[i].y * H, 4, 0, Math.PI * 2);
    g.fill();
  }
}
