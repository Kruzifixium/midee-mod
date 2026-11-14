export interface AudioMixLevels {
  playback: number
  live: number
}

export function createAudioMixLevels(playback = 1, live = 1): AudioMixLevels {
  return { playback: clamp(playback), live: clamp(live) }
}

export function setAudioMixLevel(
  levels: AudioMixLevels,
  source: keyof AudioMixLevels,
  value: number,
): void {
  levels[source] = clamp(value)
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}
