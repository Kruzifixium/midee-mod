import { describe, expect, it } from 'vitest'
import { KEYBOARD_SIZE_OPTIONS, keyboardPitchRange } from './keyboardRange'

describe('keyboardPitchRange', () => {
  it('offers only the three supported keyboard sizes', () => {
    expect(KEYBOARD_SIZE_OPTIONS).toEqual(['49', '61', '88'])
  })

  it.each([
    ['49', 36, 84],
    ['61', 36, 96],
    ['88', 21, 108],
  ] as const)('maps %s keys to the expected piano range', (size, min, max) => {
    const range = keyboardPitchRange(size)

    expect(range).toEqual({ min, max })
    expect(range.max - range.min + 1).toBe(Number(size))
  })
})
