import * as THREE from 'three';
import { SplatMesh } from '@sparkjsdev/spark';

// Etap 3: kubek jako Gaussian Splatting — miliony półprzezroczystych, kolorowych elips 3D
// odtworzonych z nagrania kubka dookoła. To prawdziwe 3D: z każdej strony widać inny fragment kubka.
//
// scale    — ile cm to jedna jednostka pliku (Scaniverse zapisuje w metrach → 100),
// origin   — punkt w pliku (w jego jednostkach), który ma trafić w `position` — np. blat pod kubkiem,
// position — gdzie w naszej scenie [cm] ma stanąć ten punkt (z < 0 = za ekranem),
// rotation — obrót skanu [°] wokół osi x i y.
export function createSplatScene(scene, { url, scale, origin, position, rotation }) {
  const splat = new SplatMesh({ url });
  splat.scale.setScalar(scale);
  splat.rotation.set(THREE.MathUtils.degToRad(rotation.x), THREE.MathUtils.degToRad(rotation.y), 0);

  // Gdzie wylądowałby `origin` bez przesunięcia — i przesuwamy cały skan tak, żeby trafił w `position`.
  splat.updateMatrixWorld(true);
  const originNow = origin.clone().applyMatrix4(splat.matrixWorld);
  splat.position.copy(position).sub(originNow);
  scene.add(splat);

  return {
    group: splat,
    setBrightness(b) {
      splat.recolor.setScalar(b);
    },
  };
}
