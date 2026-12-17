// Leave room for native window placement on small displays. Requesting
// an oversized frame lets the OS clip successive windows differently.
export function defaultWindowSize(workArea) {
  const fit = (preferred, available, minimum) =>
    preferred <= available ? preferred : Math.max(minimum, available - 32)
  return {
    width: fit(1480, workArea.width, 900),
    height: fit(940, workArea.height, 600),
  }
}
