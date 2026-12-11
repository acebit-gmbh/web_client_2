import { describe, it, expect } from 'vitest'
import { ApiError } from '@/api/client'
import {
  auditAsks,
  isReasonRequired,
  isValidReason,
  normalizeReason,
  REASON_MAX_LENGTH,
} from './reason'

describe('isValidReason', () => {
  it('accepts ordinary text and trims it', () => {
    expect(isValidReason('Ticket 4711: password rotation')).toBe(true)
    expect(isValidReason('  Prüfung der Zugangsdaten  ')).toBe(true)
    expect(normalizeReason('  Prüfung der Zugangsdaten  ')).toBe('Prüfung der Zugangsdaten')
  })

  it('refuses an empty or blank reason', () => {
    expect(isValidReason('')).toBe(false)
    expect(isValidReason('   ')).toBe(false)
  })

  it('counts characters, not UTF-16 units: 512 emoji pass, 513 characters do not', () => {
    expect(isValidReason('x'.repeat(REASON_MAX_LENGTH))).toBe(true)
    expect(isValidReason('x'.repeat(REASON_MAX_LENGTH + 1))).toBe(false)
    // 1024 UTF-16 units, 512 characters
    expect(isValidReason('😀'.repeat(REASON_MAX_LENGTH))).toBe(true)
    expect(isValidReason('😀'.repeat(REASON_MAX_LENGTH) + 'x')).toBe(false)
  })

  it('refuses the characters the server refuses, inside the text', () => {
    const refused = [
      0x09, 0x0a, 0x00, 0x1f, 0x7f, 0x85, 0x9f, 0x061c, 0x200b, 0x200e, 0x200f, 0x2028, 0x202e,
      0x2060, 0x2066, 0x206f, 0xfeff, 0xd800, 0xdc00,
    ]
    for (const cp of refused) {
      expect(isValidReason(`a${String.fromCharCode(cp)}b`), `U+${cp.toString(16)}`).toBe(false)
    }
  })

  it('allows the joiners the server allows', () => {
    expect(isValidReason(`a${String.fromCharCode(0x200c)}b`)).toBe(true)
    expect(isValidReason(`a${String.fromCharCode(0x200d)}b`)).toBe(true)
  })
})

describe('auditAsks', () => {
  it('asks nothing of a database without audit settings (an older server)', () => {
    expect(auditAsks(undefined, 'audit.reason.reveal')).toBe(false)
    expect(auditAsks(undefined, 'audit.reason.delete')).toBe(false)
  })

  it('follows each setting', () => {
    const audit = { 'audit.reason.reveal': true, 'audit.reason.delete': false }
    expect(auditAsks(audit, 'audit.reason.reveal')).toBe(true)
    expect(auditAsks(audit, 'audit.reason.delete')).toBe(false)
  })

  it('takes a missing or non-boolean member, or a broken object, as asking', () => {
    expect(auditAsks({}, 'audit.reason.reveal')).toBe(true)
    expect(auditAsks({ 'audit.reason.delete': 'no' }, 'audit.reason.delete')).toBe(true)
    expect(auditAsks({ 'audit.reason.delete': 0 }, 'audit.reason.delete')).toBe(true)
    expect(auditAsks(null, 'audit.reason.reveal')).toBe(true)
  })
})

describe('isReasonRequired', () => {
  it('is the 403 with the word reason required, and nothing else', () => {
    expect(
      isReasonRequired(new ApiError(403, 403, 'Please give a reason.', 'reason required')),
    ).toBe(true)
    expect(isReasonRequired(new ApiError(403, 403, 'Access denied.'))).toBe(false)
    expect(isReasonRequired(new ApiError(403, 4031, 'Invalid second password.'))).toBe(false)
    expect(
      isReasonRequired(new ApiError(400, 400, 'The reason is not valid.', 'reason required')),
    ).toBe(false)
    expect(isReasonRequired(new Error('reason required'))).toBe(false)
  })
})
