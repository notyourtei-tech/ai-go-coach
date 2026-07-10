/**
 * Simple sound effect system using Web Audio API.
 * No external audio files needed — all sounds are synthesized.
 */

let audioCtx: AudioContext | null = null
let globalVolume = 0.5
let soundEnabled = true

export function setSoundEnabled(enabled: boolean) {
  soundEnabled = enabled
  try { localStorage.setItem('go-sound-enabled', String(enabled)) } catch { /* ignore */ }
}

export function setSoundVolume(vol: number) {
  globalVolume = Math.max(0, Math.min(1, vol))
  try { localStorage.setItem('go-sound-volume', String(globalVolume)) } catch { /* ignore */ }
}

export function getSoundSettings(): { enabled: boolean; volume: number } {
  return { enabled: soundEnabled, volume: globalVolume }
}

export function loadSoundSettings() {
  try {
    const savedEnabled = localStorage.getItem('go-sound-enabled')
    if (savedEnabled !== null) soundEnabled = savedEnabled === 'true'
    const savedVol = localStorage.getItem('go-sound-volume')
    if (savedVol !== null) globalVolume = parseFloat(savedVol)
  } catch { /* ignore */ }
}

function getAudioContext(): AudioContext {
  if (!audioCtx) {
    audioCtx = new AudioContext()
  }
  return audioCtx
}

function playTone(
  frequency: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume: number = 0.15,
  delay: number = 0
) {
  if (!soundEnabled) return
  try {
    const ctx = getAudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = type
    osc.frequency.setValueAtTime(frequency, ctx.currentTime + delay)

    const actualVolume = volume * globalVolume
    gain.gain.setValueAtTime(0, ctx.currentTime + delay)
    gain.gain.linearRampToValueAtTime(actualVolume, ctx.currentTime + delay + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(ctx.currentTime + delay)
    osc.stop(ctx.currentTime + delay + duration)
  } catch {
    // Audio not supported — silently ignore
  }
}

/** Stone placed on board — a crisp wooden "click" */
export function playPlaceStone() {
  playTone(800, 0.08, 'sine', 0.12)
  playTone(1200, 0.04, 'sine', 0.06, 0.01)
}

/** Stones captured — a satisfying collection sound */
export function playCapture() {
  for (let i = 0; i < 3; i++) {
    playTone(600 + i * 150, 0.1, 'triangle', 0.1, i * 0.06)
  }
}

/** Invalid move attempt — a soft rejection */
export function playInvalidMove() {
  playTone(200, 0.15, 'square', 0.06)
}

/** Game over — triumphant or reflective */
export function playGameOver(winner: 'player' | 'ai' | 'draw') {
  if (winner === 'player') {
    // Ascending triumphant
    playTone(523, 0.2, 'sine', 0.12)
    playTone(659, 0.2, 'sine', 0.12, 0.15)
    playTone(784, 0.3, 'sine', 0.12, 0.3)
  } else if (winner === 'draw') {
    playTone(440, 0.3, 'triangle', 0.1)
    playTone(440, 0.3, 'triangle', 0.1, 0.3)
  } else {
    // Descending reflective
    playTone(392, 0.3, 'triangle', 0.1)
    playTone(330, 0.3, 'triangle', 0.1, 0.2)
  }
}

/** Pass — a soft tap */
export function playPass() {
  playTone(500, 0.06, 'sine', 0.08)
}

/** AI thinking — subtle processing sound */
export function playAIThinking() {
  playTone(300, 0.1, 'sine', 0.04)
  playTone(400, 0.1, 'sine', 0.04, 0.08)
}

/** Button click feedback */
export function playClick() {
  playTone(1000, 0.04, 'sine', 0.06)
}

/** Undo sound */
export function playUndo() {
  playTone(500, 0.08, 'triangle', 0.08)
  playTone(400, 0.08, 'triangle', 0.08, 0.05)
}

/** Correct answer in practice */
export function playCorrect() {
  playTone(660, 0.12, 'sine', 0.1)
  playTone(880, 0.15, 'sine', 0.1, 0.1)
}

/** Wrong answer in practice */
export function playWrong() {
  playTone(300, 0.15, 'sawtooth', 0.06)
  playTone(250, 0.2, 'sawtooth', 0.06, 0.12)
}
