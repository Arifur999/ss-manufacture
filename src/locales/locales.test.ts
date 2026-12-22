import { describe, expect, it } from 'vitest'
import EN from './en.json'
import BN from './bn.json'

/**
 * The two files have to carry the same keys.
 *
 * `t` falls back to English for a key Bangla has not got, and it does it
 * silently: the shop that works in Bangla all day meets one English sentence
 * in the middle of a Bangla screen, and nothing anywhere says so. Adding a
 * string to one file and forgetting the other is the easiest mistake to make
 * in this repo and the hardest to notice, so it fails here instead.
 */

const en = EN as Record<string, string>
const bn = BN as Record<string, string>

describe('en.json and bn.json', () => {
  it('carry exactly the same keys', () => {
    const missingInBn = Object.keys(en).filter(key => !(key in bn))
    const missingInEn = Object.keys(bn).filter(key => !(key in en))
    expect(missingInBn, `not translated into Bangla: ${missingInBn.join(', ')}`).toEqual([])
    expect(missingInEn, `in Bangla only: ${missingInEn.join(', ')}`).toEqual([])
  })

  it('have something to show for every key', () => {
    // An empty string reads as a missing label on the screen, not as English.
    const blank = [
      ...Object.keys(en).filter(key => !String(en[key] ?? '').trim()),
      ...Object.keys(bn).filter(key => !String(bn[key] ?? '').trim()),
    ]
    expect(blank, `empty: ${blank.join(', ')}`).toEqual([])
  })
})
