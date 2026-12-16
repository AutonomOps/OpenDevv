// Each bar lasts 2.5 seconds at 96 bpm. End both arrangements on the tonic.
// Keep the bass and pulse centered. Spread the keys and their echoes
// across the stereo field to leave room for a centered narrator.
export function score({ stereo = false, duration = 40 } = {}) {
  const rate = 48000
  const channels = stereo ? 2 : 1
  const samples = new Float32Array(rate * duration * channels)
  const tau = 2 * Math.PI
  const beat = 60 / 96
  function sound(time, seconds, volume, wave, pan = 0) {
    const start = Math.round(time * rate)
    const count = Math.min(Math.round(seconds * rate), samples.length / channels - start)
    const left = stereo ? Math.sqrt(1 - pan) : 1
    const right = Math.sqrt(1 + pan)
    for (let i = 0; i < count; i++) {
      const t = i / rate
      const envelope = Math.min(1, i / 120, (count - i) / 400)
      const sample = wave(t) * envelope * volume
      const index = (start + i) * channels
      samples[index] += sample * left
      if (stereo) samples[index + 1] += sample * right
    }
  }
  function key(time, midi, duration, gain, pan = 0) {
    const w = tau * 440 * 2 ** ((midi - 69) / 12)
    sound(time, duration, gain, t =>
      (Math.sin(w * t) + .16 * Math.sin(2.003 * w * t) * Math.exp(-7 * t))
      * (1 - Math.exp(-85 * t)) * Math.exp(-4 * t / duration), pan)
  }

  const voicings = [[38, 57, 61, 64, 66], [45, 59, 61, 64, 68],
    [42, 57, 61, 64, 69], [40, 56, 59, 62, 66]]
  const bars = duration / (beat * 4)
  for (let bar = 0; bar < bars; bar++) {
    const start = bar * beat * 4
    const chord = voicings[bar === bars - 1 ? 0 : bar % 4]
    const last = bar === bars - 1
    key(start, chord[0], 2.4, .12)
    for (let i = 1; i < chord.length; i++) key(start + i * .024, chord[i], 2.35, .052, (i - 2.5) * .3)
    // Open up the rhythm during the graph exploration. Repeat the
    // opening figure once at the review cut and resolve on the tonic.
    const notes = bar < 8 || bar === 12 ? [3, 1, 4, 2] : [2, 4, 3, 1]
    const offsets = bar >= 8 && bar < 12 ? [0, 1.5, 2.75] : [0, .75, 1.5, 2.5]
    for (const [index, offset] of (last ? [0] : offsets).entries()) {
      const pitch = last ? 74 : chord[notes[index]] + 12
      const pan = index % 2 ? .36 : -.36
      key(start + beat * offset, pitch, last ? 2.4 : .91, .044, pan)
      key(start + beat * (offset + .5), pitch, .55, .012, -pan)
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
