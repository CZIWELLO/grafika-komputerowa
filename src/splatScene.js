import * as THREE from 'three';
import { SplatMesh } from '@sparkjsdev/spark';

// Etap 3: kubek jako Gaussian Splatting — miliony półprzezroczystych, kolorowych elips 3D
// odtworzonych z nagrania kubka dookoła. To prawdziwe 3D: z każdej strony widać inny fragment kubka.
//
// scale    — ile cm to jedna jednostka pliku (Scaniverse zapisuje w metrach → 100),
// origin   — punkt w pliku (w jego jednostkach), który ma trafić w `position` — np. blat pod kubkiem,
// position — gdzie w naszej scenie [cm] ma stanąć ten punkt (z < 0 = za ekranem),
// rotation — obrót skanu [°] wokół osi x i y,
// crop     — pudełko { min, max } w jednostkach pliku; splaty spoza niego są ukrywane.
export function createSplatScene(scene, { url, scale, origin, position, rotation, crop }) {
  const splat = new SplatMesh({ url });
  splat.scale.setScalar(scale);
  scene.add(splat);

  // Ustawia skan obrócony o `angleY` stopni wokół pionowej osi. Obracamy, a potem przesuwamy cały skan tak,
  // żeby `origin` (blat pod kubkiem) trafił w `position` — dzięki temu kubek obraca się w miejscu.
  function place(angleY) {
    splat.rotation.set(THREE.MathUtils.degToRad(rotation.x), THREE.MathUtils.degToRad(angleY), 0);
    splat.position.set(0, 0, 0);
    splat.updateMatrixWorld(true);
    const originNow = origin.clone().applyMatrix4(splat.matrixWorld);
    splat.position.copy(position).sub(originNow);
  }
  let angle = rotation.y; // obecny obrót [°]
  let targetAngle = rotation.y; // obrót, do którego płynnie dążymy
  place(angle);

  // Które splaty ukryć (przezroczystość 0):
  // 1. te spoza pudełka `crop` — skan z telefonu ma pojedyncze „śmieci” daleko od kubka,
  //    które migają na krawędziach ekranu,
  // 2. te, które przy obecnym obrocie stoją PRZED kubkiem (od strony oglądającego) i wystają ponad blat —
  //    np. pluszak, który stał za kubkiem, po obrocie o 180° zasłaniałby go.
  const box = new THREE.Box3(crop.min, crop.max);
  let originalOpacity = null; // prawdziwa przezroczystość każdego splatu (zapamiętana po wczytaniu)

  function updateVisibility() {
    if (!originalOpacity) return; // plik jeszcze się nie wczytał
    // Kierunek „do oglądającego” we współrzędnych pliku: oś +z sceny obrócona o −kąt.
    const a = THREE.MathUtils.degToRad(targetAngle);
    const toViewer = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const fromMug = new THREE.Vector3();
    const splats = splat.packedSplats;
    splats.forEachSplat((i, center, scales, quaternion, opacity, color) => {
      fromMug.subVectors(center, origin);
      const inFront = fromMug.dot(toViewer) > 0.09 && fromMug.y > 0.01; // > 9 cm przed kubkiem (ucho ma ~7 cm), > 1 cm nad blatem
      const visible = box.containsPoint(center) && !inFront;
      splats.setSplat(i, center, scales, quaternion, visible ? originalOpacity[i] : 0, color);
    });
    splats.needsUpdate = true; // wyślij zmienione dane do karty graficznej
  }

  splat.initialized.then(() => {
    originalOpacity = new Float32Array(splat.packedSplats.numSplats);
    splat.packedSplats.forEachSplat((i, center, scales, quaternion, opacity) => (originalOpacity[i] = opacity));
    updateVisibility();
  });

  return {
    group: splat,
    setBrightness(b) {
      splat.recolor.setScalar(b);
    },
    // Obróć kubek o `degrees` (np. 90 = następna strona). Obrót dzieje się płynnie w update().
    turn(degrees) {
      targetAngle += degrees;
      updateVisibility();
    },
    // Wywoływane co klatkę: obrót zbliża się do docelowego o 10% różnicy.
    update() {
      if (Math.abs(targetAngle - angle) < 0.01) return;
      angle += (targetAngle - angle) * 0.1;
      place(angle);
    },
  };
}
