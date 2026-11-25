import * as THREE from 'three';
import { SplatMesh } from '@sparkjsdev/spark';

// Etap 3: kubek jako Gaussian Splatting — miliony półprzezroczystych, kolorowych elips 3D
// odtworzonych z nagrania kubka dookoła. To prawdziwe 3D: z każdej strony widać inny fragment kubka.
//
// Plik ze skanu ma dowolną skalę i położenie, więc po wczytaniu dopasowujemy go automatycznie:
// skalujemy tak, żeby miał `height` cm wysokości, i stawiamy go dnem w punkcie `position`.
export function createSplatScene(scene, { url, height, position, rotationX }) {
  const splat = new SplatMesh({ url });
  // Większość programów zapisuje splaty z osią y w dół — obrót o 180° wokół osi x stawia je pionowo.
  splat.rotation.x = THREE.MathUtils.degToRad(rotationX);
  scene.add(splat);

  splat.initialized.then(() => {
    const box = splat.getBoundingBox(); // prostopadłościan otaczający skan (w jednostkach pliku)
    const size = box.getSize(new THREE.Vector3());
    splat.scale.setScalar(height / size.y);

    // Po skalowaniu i obrocie: przesuwamy tak, żeby środek dna był w `position`.
    splat.updateMatrixWorld(true);
    const worldBox = box.clone().applyMatrix4(splat.matrixWorld);
    const bottomCenter = new THREE.Vector3(
      (worldBox.min.x + worldBox.max.x) / 2,
      worldBox.min.y,
      (worldBox.min.z + worldBox.max.z) / 2,
    );
    splat.position.add(position.clone().sub(bottomCenter));
  });

  return {
    group: splat,
    setBrightness(b) {
      splat.recolor.setScalar(b);
    },
  };
}
