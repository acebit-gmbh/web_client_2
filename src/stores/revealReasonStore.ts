import { create } from 'zustand'

/**
 * The reason the user gave for opening an entry, while the entry stays open
 * (Server 20.0.0+, where the database's `audit.reason.reveal` asks for one).
 * The detail panel and the edit form read the entry with it, and the
 * one-time code offers it again. The detail panel drops it when the entry is
 * closed, so the next opening asks again.
 */
interface RevealReasonState {
  reasons: Map<string, string>
  getReason: (dbId: string, entryId: string) => string | undefined
  setReason: (dbId: string, entryId: string, reason: string) => void
  clearReason: (dbId: string, entryId: string) => void
}

const keyOf = (dbId: string, entryId: string) => `${dbId}/${entryId}`

export const useRevealReasonStore = create<RevealReasonState>((set, get) => ({
  reasons: new Map(),

  getReason: (dbId, entryId) => get().reasons.get(keyOf(dbId, entryId)),

  setReason: (dbId, entryId, reason) =>
    set((state) => {
      const next = new Map(state.reasons)
      next.set(keyOf(dbId, entryId), reason)
      return { reasons: next }
    }),

  clearReason: (dbId, entryId) =>
    set((state) => {
      const next = new Map(state.reasons)
      next.delete(keyOf(dbId, entryId))
      return { reasons: next }
    }),
}))
