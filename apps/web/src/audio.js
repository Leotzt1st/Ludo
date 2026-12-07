let context
export function unlockSound() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    context ??= new Audio()
    if (context.state === 'suspended') context.resume().catch(() => {})
  } catch {
    // The game remains playable when the browser blocks audio.
  }
}

export function playSound(event, won, volume) {
  if (!context || context.state !== 'running' || !volume) return
  const notes = won ? [523,659,784,1046] : event.kind === 'defeat' ? [523,392,262] : event.captured?.length ? [410,290,220]
    : event.completed ? [440,659,880] : event.safe ? [520,710]
    : event.kind === 'roll' ? [220,330,260] : event.kind === 'move' ? [415] : [550,660]
  notes.forEach((freq,i) => {
    const osc = context.createOscillator()
    const gain = context.createGain()
    const t = context.currentTime+i*.066
    osc.frequency.setValueAtTime(freq,t)
    gain.gain.setValueAtTime(.07*volume,t)
    gain.gain.exponentialRampToValueAtTime(.001,t+.18)
    osc.connect(gain).connect(context.destination)
    osc.start(t)
    osc.stop(t+.18)
  })
}

const chords = [[261.63,329.63,392],[220,261.63,329.63],[174.61,261.63,349.23],[196,246.94,293.66]]
export function startMusic(volume) {
  if (!volume || !context) return
  let index = 0
  const voices = new Set()
  const tick = () => {
    if (context.state !== 'running' || document.hidden) return
    const chord = chords[index++ % chords.length]
    const time = context.currentTime
    for (const freq of chord) {
      const osc = context.createOscillator()
      const gain = context.createGain()
      voices.add(osc)
      osc.onended = () => { voices.delete(osc);gain.disconnect() }
      osc.frequency.value = freq
      gain.gain.setValueAtTime(.001,time)
      gain.gain.exponentialRampToValueAtTime(.012*volume+.001,time+.45)
      gain.gain.exponentialRampToValueAtTime(.001,time+1.7)
      osc.connect(gain).connect(context.destination)
      osc.start(time)
      osc.stop(time+1.72)
    }
  }
  tick()
  const timer = setInterval(tick,2100)
  return () => {
    clearInterval(timer)
    for (const osc of voices) osc.stop()
  }
}
