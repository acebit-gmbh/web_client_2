import { ApiError } from '@/api/client'
import type { DatabaseAuditSettings } from '@/api/types'

/**
 * The user's reason (Server 20.0.0+). A database can ask for one before a
 * password or another protected value is shown and before anything is
 * deleted; the `audit` member of GET /databases/{id} says which. The reason
 * travels in the X-PD-Reason header (Base64 of its UTF-8 text, see
 * apiClient) and becomes the reason of the request's record in the server's
 * audit trail.
 */

/** The most characters a reason may have; an emoji counts as one. */
export const REASON_MAX_LENGTH = 512

/** `error.word` of a read or a delete refused because the reason is missing. */
export const REASON_REQUIRED_WORD = 'reason required'

export type AuditReasonSetting = 'audit.reason.reveal' | 'audit.reason.delete'

/**
 * Whether the database asks for the user's reason. A database without
 * `audit` - an older server - asks for none, and must not be sent the header:
 * that server's CORS preflight does not allow it. A member that is missing or
 * not a boolean counts as asking, as the server's own rule does when it cannot
 * read the settings.
 */
export function auditAsks(
  audit: DatabaseAuditSettings | null | undefined,
  setting: AuditReasonSetting,
): boolean {
  if (audit === undefined) return false
  if (audit === null || typeof audit !== 'object') return true
  return audit[setting] !== false
}

/**
 * Characters the server refuses in a reason: control characters (a line
 * break and a tab included), the line and paragraph separators, characters
 * that change the direction of the text, invisible formatting characters and
 * a lone half of a surrogate pair.
 */
function isRefusedCharacter(cp: number): boolean {
  return (
    cp <= 0x1f ||
    (cp >= 0x7f && cp <= 0x9f) ||
    cp === 0x061c ||
    cp === 0x200b ||
    cp === 0x200e ||
    cp === 0x200f ||
    (cp >= 0x2028 && cp <= 0x202e) ||
    (cp >= 0x2060 && cp <= 0x206f) ||
    cp === 0xfeff ||
    (cp >= 0xd800 && cp <= 0xdfff)
  )
}

/** The reason as it is sent: without leading and trailing blanks. */
export function normalizeReason(text: string): string {
  return text.trim()
}

/** Whether the server accepts the text, once trimmed, as a reason. */
export function isValidReason(text: string): boolean {
  const reason = normalizeReason(text)
  if (!reason) return false
  let length = 0
  // for...of walks code points, so a surrogate pair is one character and a
  // lone surrogate stays a character of its own.
  for (const ch of reason) {
    if (isRefusedCharacter(ch.codePointAt(0)!)) return false
    length++
  }
  return length <= REASON_MAX_LENGTH
}

/** The server refused a read or a delete because the user's reason is missing. */
export function isReasonRequired(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && err.word === REASON_REQUIRED_WORD
}
