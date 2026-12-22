import { describe, expect, it } from 'vitest'
import { fill, formatPhone, whenText } from './leadWords'

describe('lead words', () => {
  it('writes a moment as 15/11/2026 10:30 AM', () => {
    expect(whenText(new Date(2026, 10, 15, 10, 30))).toBe('15/11/2026 10:30 AM')
    expect(whenText(new Date(2026, 10, 15, 0, 5))).toBe('15/11/2026 12:05 AM')
    expect(whenText(new Date(2026, 10, 15, 14, 22))).toBe('15/11/2026 2:22 PM')
    expect(whenText(null)).toBe('')
    expect(whenText('not a date')).toBe('')
  })

  it('fills blanks and splits a phone number as designed', () => {
    expect(fill('{n} of {n}', { n: 2 })).toBe('2 of 2')
    expect(formatPhone('01712345678')).toBe('01712-345678')
  })
})
