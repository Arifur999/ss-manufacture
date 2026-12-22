// ---------------------------------------------------------------------------
// The phone boxes on a receive memo.
//
// Two numbers are written on one of these: the driver's and the receiver's.
// Both exist to be rung later - when a piece is missing off the lorry, nobody
// looks these up, they dial them - so both are held to the same rule, and it
// is a forgiving one:
//
//   * a Bangladeshi mobile is stored the way the rest of the app stores one,
//     01XXXXXXXXX, however it was typed or pasted;
//   * any other number is kept exactly as written - a landline, an office
//     extension, the number an employee's record has had on file for years;
//   * text with no number in it is refused, because "ask Rahim" is not
//     something anybody can dial.
//
// The receiver's box was briefly held to "a Bangladeshi mobile or nothing",
// and that refused the shop's own data: the form fills this box itself from
// the employee list, so a receptionist's landline on file made the memo
// unsaveable for a field the user never typed in. A memo is a record of what
// happened at the gate, not a contact list to validate.
// ---------------------------------------------------------------------------

import { normalizeBdPhone } from './bdPhone'

export interface MemoPhone {
  /** False only for text with no digit in it, which cannot be dialled. */
  ok: boolean
  /** What to save: canonical for a BD mobile, as typed for anything else. */
  value: string
}

export function memoPhone(value: unknown): MemoPhone {
  const typed = typeof value === 'string' ? value.trim() : ''
  if (!typed) return { ok: true, value: '' }

  const mobile = normalizeBdPhone(typed)
  if (mobile) return { ok: true, value: mobile }

  return { ok: /\d/.test(typed), value: typed }
}

/** The receiver's phone box: what it shows, and what the list last put there. */
export interface PhoneBox {
  phone: string
  /** The number the employee list wrote in, '' once the box is the user's. */
  filled: string
}

/**
 * What that box holds after the receiver's name changes.
 *
 * The list may only write in a box it is holding itself - an empty one, or one
 * still showing the number it put there. A number typed by hand belongs to
 * whoever is at the gate right now, and typing a name afterwards must not
 * replace it with a stale payroll number; equally, a number the list filled in
 * must leave with the name it came with, or the memo is saved with one
 * person's name against another person's phone.
 */
export function phoneBoxForName(box: PhoneBox, employeePhone: string): PhoneBox {
  const theLists = !box.phone.trim() || box.phone === box.filled
  if (!theLists) return box
  return { phone: employeePhone, filled: employeePhone }
}
