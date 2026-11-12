import { describe, expect, it } from 'vitest'
import { createAudioMixLevels, setAudioMixLevel } from './audioMixLevels'

describe('audio mix levels', () => {
  it('keeps playback and live levels independent', () => {
    const levels = createAudioMixLevels(0.8, 0.7)
    setAudioMixLevel(levels, 'playback', 0)
    expect(levels.playback).toBe(0)
    expect(levels.live).toBe(0.7)
  })

  it('clamps each source level independently', () => {
    const levels = createAudioMixLevels(2, -1)
    expect(levels.playback).toBe(1)
    expect(levels.live).toBe(0)
  })
})
