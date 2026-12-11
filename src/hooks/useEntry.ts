import { useQuery } from '@tanstack/react-query'
import { getEntry } from '@/api/entries'

export function useEntry(
  dbId: string | null,
  entryId: string | null,
  secondPassword?: string,
  /** The user's reason, where the database asks for one (Server 20.0.0+). */
  reason?: string,
) {
  return useQuery({
    // Key by unlock *state*, never the plaintext second password — the key is
    // visible in React Query Devtools and lives in the cache. Invalidation is
    // by the ['entry', dbId, entryId] prefix, and EntryDetail removes the
    // errored query when a cached password is rejected, so a fresh password
    // still triggers a refetch. Likewise a read with the user's reason has a
    // key of its own (never the reason's text), so a read refused for want of
    // one is made again once the reason is given.
    queryKey: reason
      ? ['entry', dbId, entryId, secondPassword ? 'unlocked' : 'locked', 'reason']
      : ['entry', dbId, entryId, secondPassword ? 'unlocked' : 'locked'],
    queryFn: () => getEntry(dbId!, entryId!, secondPassword, reason),
    enabled: !!dbId && !!entryId,
  })
}
