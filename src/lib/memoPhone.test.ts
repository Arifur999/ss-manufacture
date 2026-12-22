import { describe, expect, it } from 'vitest'
import MODAL from '../components/ReceiveMemoModal.tsx?raw'
import { memoPhone, phoneBoxForName } from './memoPhone'

describe('memoPhone', () => {
  it('leaves an empty box empty', () => {
    expect(memoPhone('')).toEqual({ ok: true, value: '' })
    expect(memoPhone('   ')).toEqual({ ok: true, value: '' })
    expect(memoPhone(null)).toEqual({ ok: true, value: '' })
    expect(memoPhone(undefined)).toEqual({ ok: true, value: '' })
  })

  it('stores a Bangladeshi mobile the way the rest of the app does', () => {
    expect(memoPhone('01712345678')).toEqual({ ok: true, value: '01712345678' })
    expect(memoPhone('+8801712345678')).toEqual({ ok: true, value: '01712345678' })
    expect(memoPhone(' 01712-345678 ')).toEqual({ ok: true, value: '01712345678' })
  })

  it('keeps any other number exactly as it was written', () => {
    // A landline, a shared office line, an extension - all of them things a
    // shop really writes on a gate pass, and none of them a reason to refuse
    // the memo.
    expect(memoPhone('02-9876543')).toEqual({ ok: true, value: '02-9876543' })
    expect(memoPhone('01711-234567 ext 4')).toEqual({ ok: true, value: '01711-234567 ext 4' })
    expect(memoPhone('0171234567')).toEqual({ ok: true, value: '0171234567' })
  })

  it('refuses only text nobody can dial', () => {
    expect(memoPhone('ask Rahim')).toEqual({ ok: false, value: 'ask Rahim' })
    expect(memoPhone('N/A')).toEqual({ ok: false, value: 'N/A' })
  })

})

describe('phoneBoxForName', () => {
  const list = (phone: string) => ({ phone, filled: phone })

  it('fills an empty box from the employee list', () => {
    expect(phoneBoxForName({ phone: '', filled: '' }, '01711111111'))
      .toEqual({ phone: '01711111111', filled: '01711111111' })
  })

  it('swaps one listed employee for another', () => {
    expect(phoneBoxForName(list('01711111111'), '01822222222'))
      .toEqual({ phone: '01822222222', filled: '01822222222' })
  })

  it('takes the list\'s number back out when the name stops matching', () => {
    // Typing on to "Rahim Guard" must not leave Rahim the storekeeper's phone
    // standing under a different person's name.
    expect(phoneBoxForName(list('01711111111'), ''))
      .toEqual({ phone: '', filled: '' })
  })

  it('never touches a number typed by hand', () => {
    // The number the man at the gate just read out, then his name typed after
    // it: his name happens to be on the payroll with an old number.
    const typed = { phone: '01812345678', filled: '' }
    expect(phoneBoxForName(typed, '01711111111')).toEqual(typed)
    expect(phoneBoxForName(typed, '')).toEqual(typed)
  })

  it('treats a box holding only spaces as empty', () => {
    expect(phoneBoxForName({ phone: '   ', filled: '' }, '01711111111'))
      .toEqual({ phone: '01711111111', filled: '01711111111' })
  })
})

describe('the receive memo form', () => {
  it('puts both of its phone boxes through this rule', () => {
    // The driver's number is the one the shop rings when a piece is missing
    // off the lorry. It was being saved raw while the receiver's was held to
    // a stricter rule in the same submit - two answers on one form.
    expect(MODAL).toMatch(/memoPhone\(driverPhone\)/)
    expect(MODAL).toMatch(/memoPhone\(receiverPhone\)/)
  })
})
