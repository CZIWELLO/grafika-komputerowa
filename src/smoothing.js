// Wygładzanie drgań pozycji głowy — filtr „One Euro” (Casiez, Roussel, Vogel, 2012).
//
// MediaPipe co klatkę podaje pozycję oczu z dokładnością ok. ±0,3 cm, więc nawet gdy siedzimy
// nieruchomo, liczby lekko „trzęsą się” i obraz drga. Zwykłe uśrednianie usuwa drgania,
// ale opóźnia ruch. Ten filtr dobiera siłę wygładzania do prędkości:
//   - głowa prawie stoi  → mocne wygładzanie (drgania znikają),
//   - głowa szybko się rusza → słabe wygładzanie (obraz nadąża bez opóźnienia).
//
// minCutoff — jak mocno wygładzać w bezruchu [Hz]; mniej = gładziej, ale wolniej,
// beta      — jak szybko słabnie wygładzanie przy ruchu; więcej = mniejsze opóźnienie.
export function createSmoother(minCutoff, beta) {
  let value = null; // wygładzona wartość
  let speed = 0; // wygładzona prędkość [jednostki/s]
  let lastTime = 0;

  // Jaką część zmiany przepuścić w tej klatce (0..1), żeby odciąć drgania szybsze niż `cutoff` Hz.
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

  return function smooth(x, time) {
    if (value === null) {
      value = x;
      lastTime = time;
      return x;
    }
    const dt = Math.max(time - lastTime, 0.001); // [s]
    lastTime = time;
    speed += alpha(1, dt) * ((x - value) / dt - speed);
    value += alpha(minCutoff + beta * Math.abs(speed), dt) * (x - value);
    return value;
  };
}
