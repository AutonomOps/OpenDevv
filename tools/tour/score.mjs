// Sixteen bars at 96 bpm. A new phrase starts on both chapter cuts.
// Generate PCM here so a fresh render has no remote audio dependencies.
export function score() {
  const rate = 48000
  const samples = new Float32Array(rate * 40)
  const tau = 2 * Math.PI
  const beat = 60 / 96
  function sound(time, seconds, volume, wave) {
    const start = Math.round(time * rate)
    const count = Math.min(Math.round(seconds * rate), samples.length - start)
    for (let i = 0; i < count; i++) {
      const t = i / rate
      const envelope = Math.min(1, i / 120, (count - i) / 400)
      samples[start + i] += wave(t) * envelope * volume
    }
  }
  function key(time, midi, duration, gain) {
    const w = tau * 440 * 2 ** ((midi - 69) / 12)
    sound(time, duration, gain, t =>
      (Math.sin(w * t) + .16 * Math.sin(2.003 * w * t) * Math.exp(-7 * t))
      * (1 - Math.exp(-85 * t)) * Math.exp(-4 * t / duration))
  }

  const voicings = [[38, 57, 61, 64, 66], [45, 59, 61, 64, 68],
    [42, 57, 61, 64, 69], [40, 56, 59, 62, 66]]
  for (let bar = 0; bar < 16; bar++) {
    const start = bar * beat * 4
    const chord = voicings[bar === 15 ? 0 : bar % 4]
    const last = bar === 15
    key(start, chord[0], 2.4, .14)
    for (let i = 1; i < chord.length; i++) key(start + i * .024, chord[i], 2.35, .052)
    const notes = bar < 8 ? [3, 1, 4, 2] : [2, 4, 3, 1]
    for (const [index, offset] of (last ? [0] : [0, .75, 1.5, 2.5]).entries()) {
      key(start + beat * offset, chord[notes[index]] + 12, last ? 2.4 : .91, .049)
      key(start + beat * (offset + .5), chord[notes[index]] + 12, .55, .012)
    }
    if (last) continue
    for (const offset of [0, 2]) {
      sound(start + offset * beat, .32, .105, t =>
        Math.sin(tau * (51 * t + 1.3 * (1 - Math.exp(-48 * t)))) * Math.exp(-15 * t))
      sound(start + (offset + 1) * beat, .09, .021, t =>
        Math.sin(tau * 930 * t + 2 * Math.sin(tau * 2130 * t)) * Math.exp(-54 * t))
    }
  }
  const bytes = Buffer.alloc(samples.length * 2)
  samples.forEach((sample, i) => bytes.writeInt16LE(Math.round(32767 * Math.tanh(1.6 * sample)), i * 2))
  return bytes
}
