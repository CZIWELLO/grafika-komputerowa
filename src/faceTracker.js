import { FilesetResolver, FaceDetector } from '@mediapipe/tasks-vision';

// Z internetu pobierany jest tylko kod (WASM) i model sieci neuronowej.
// Obraz z kamery jest analizowany w przeglądarce i nigdzie nie jest wysyłany.
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

// Włącza kamerkę i co klatkę wywołuje onFace({ x, y, z }) — pozycję punktu między oczami
// w cm względem kamerki (x w prawo, y w górę, z = odległość) — albo onFace(null), gdy nie ma twarzy.
export async function startFaceTracking({ fovDeg, eyeSpacingCm }, onFace) {
  // Podgląd kamerki (klawisz C): lustrzane wideo + kropka w miejscu między oczami.
  const preview = document.createElement('div');
  preview.id = 'camera';
  preview.hidden = true;
  const video = document.createElement('video');
  const dot = document.createElement('div');
  preview.append(video, dot);
  document.body.append(preview);

  video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
  video.muted = true;
  video.playsInline = true;
  await video.play();

  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const detector = await FaceDetector.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
    runningMode: 'VIDEO',
  });

  // Ogniskowa kamerki w pikselach, z jej kąta widzenia (model kamery otworkowej).
  let focalPx = video.videoWidth / (2 * Math.tan((fovDeg * Math.PI) / 180 / 2));
  let eyesPx = 0; // odległość między oczami na obrazie z ostatniej klatki
  let lastTime = -1;

  function loop() {
    // Analizujemy tylko nowe klatki z kamerki (kamera ma ~30 fps, ekran często 60+).
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const face = detector.detectForVideo(video, performance.now()).detections[0];

      if (!face) {
        onFace(null);
      } else {
        const W = video.videoWidth;
        const H = video.videoHeight;
        const [eyeA, eyeB] = face.keypoints; // punkty 0 i 1 to oczy (współrzędne 0..1)
        const u = (eyeA.x + eyeB.x) / 2; // środek między oczami na obrazie
        const v = (eyeA.y + eyeB.y) / 2;
        eyesPx = Math.hypot((eyeA.x - eyeB.x) * W, (eyeA.y - eyeB.y) * H);

        // Im mniejszy rozstaw oczu na obrazie, tym dalej jest twarz.
        const z = (focalPx * eyeSpacingCm) / eyesPx;
        // Minus, bo kamera patrzy na nas: gdy przesuwamy się w prawo, na obrazie idziemy w lewo.
        const x = (-(u - 0.5) * W * z) / focalPx;
        const y = (-(v - 0.5) * H * z) / focalPx;
        onFace({ x, y, z });

        dot.style.left = `${(1 - u) * 100}%`;
        dot.style.top = `${v * 100}%`;
      }
    }
    requestAnimationFrame(loop);
  }
  loop();

  return {
    togglePreview() {
      preview.hidden = !preview.hidden;
    },
    // Usiądź dokładnie distanceCm od kamerki i wywołaj — poprawia ogniskową tak, żeby odległość się zgadzała.
    calibrate(distanceCm) {
      if (!eyesPx) return;
      focalPx = (eyesPx * distanceCm) / eyeSpacingCm;
      const fov = ((2 * Math.atan(video.videoWidth / (2 * focalPx))) * 180) / Math.PI;
      console.log(`Kalibracja: wpisz w src/main.js  const CAMERA_FOV = ${fov.toFixed(1)};`);
    },
  };
}
