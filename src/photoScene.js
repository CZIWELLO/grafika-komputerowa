import * as THREE from 'three';

// Etap 1: płaskie zdjęcie wypchnięte mapą głębi (2,5D).
// depth — jak daleko za ekranem stoi tył zdjęcia (ściana) [cm],
// relief — o ile cm mapa głębi wypycha do przodu najbliższe miejsca (białe).
export function createPhotoScene(scene, { depth, relief }) {
  const group = new THREE.Group();
  scene.add(group);

  // Równe światło z każdej strony. Natężenie π daje dokładnie oryginalne kolory zdjęcia.
  const light = new THREE.AmbientLight('white', Math.PI);
  group.add(light);

  let photo = null; // płaszczyzna ze zdjęciem
  let aspect = 1; // szerokość / wysokość zdjęcia
  let lastFit = null;

  new THREE.TextureLoader().load('/mug.png', (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    aspect = texture.image.width / texture.image.height;

    // Płaszczyzna 1 × 1 podzielona na siatkę 256 × 192 punktów, żeby dało się ją wygiąć.
    // Prawdziwy rozmiar nadajemy przez scale w fit().
    // displacementMap: każdy punkt siatki jest wypychany do przodu o (jasność mapy głębi) · relief cm.
    photo = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1, 256, 192),
      new THREE.MeshLambertMaterial({
        map: texture,
        displacementMap: new THREE.TextureLoader().load('/depth.png'),
        displacementScale: relief,
      }),
    );
    photo.position.z = -depth;
    group.add(photo);
    if (lastFit) fit(lastFit);
  });

  // Zdjęcie dobieramy tak, żeby zawsze zakrywało ekran.
  // Patrząc prosto, zdjęcie widać na ekranie pomniejszone o k = EYE / (EYE + DEPTH).
  // Przy ruchu głowy o MOVE cm zdjęcie przesuwa się o MOVE · DEPTH / (EYE + DEPTH).
  // Zdjęcie musi więc pokryć ekran plus ten zapas z każdej strony (jak CSS „cover”).
  // Liczymy dla oka najbliżej ekranu (minZ) — wtedy zdjęcie wygląda na najmniejsze.
  function fit(params) {
    lastFit = params;
    if (!photo) return;
    const { winW, winH, minZ, moveX, moveY } = params;
    const k = minZ / (minZ + depth);
    const shift = depth / (minZ + depth);
    const needW = (winW + 2 * moveX * shift) / k;
    const needH = (winH + 2 * moveY * shift) / k;
    const photoH = Math.max(needH, needW / aspect);
    photo.scale.set(photoH * aspect, photoH, 1);
  }

  return {
    group,
    fit,
    setBrightness(b) {
      light.intensity = Math.PI * b;
    },
    toggleWireframe() {
      if (photo) photo.material.wireframe = !photo.material.wireframe;
    },
  };
}
