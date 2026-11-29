/**
 * The audible notification that came with each written hint in the study.
 * Synthesised, so no audio file is needed. Browsers only allow sound after the
 * user has interacted with the page, which a player has by the first hint.
 */
let ctx: AudioContext | null = null

export function playHintChime() {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime
    ;[880, 1320].forEach((freq, i) => {
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      const t = start + i * 0.14
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.18, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45)
      osc.connect(gain).connect(ctx!.destination)
      osc.start(t)
      osc.stop(t + 0.5)
    })
  } catch {
    // No audio available (e.g. tests or a locked-down browser): the written hint still shows.
  }
}
