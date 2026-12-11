import { useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getDatabase } from '@/api/databases'
import type { DatabaseAuditSettings } from '@/api/types'
import { auditAsks, isReasonRequired } from '@/lib/reason'

/**
 * The database's audit settings (Server 20.0.0+): the `audit` member of
 * GET /databases/{id}, which the list of databases does not carry.
 * Undefined while unknown, when the database has none (an older server)
 * and when it could not be read; the server's refusal with `reason required`
 * covers the last case. `pending` is true until the first answer, so that an
 * entry is not read before it is known whether a reason is asked.
 *
 * `reread`: the vault page reads the settings again each time the user opens
 * the database. Every other caller uses what is there, and reads only where
 * nothing is.
 */
export function useDatabaseAudit(
  dbId: string | null | undefined,
  { reread = false }: { reread?: boolean } = {},
): { audit: DatabaseAuditSettings | undefined; pending: boolean } {
  const { data, isPending } = useQuery({
    queryKey: ['database', dbId],
    queryFn: () => getDatabase(dbId!),
    enabled: !!dbId,
    staleTime: reread ? 0 : Infinity,
    refetchOnWindowFocus: false,
  })
  return { audit: data?.audit, pending: !!dbId && isPending }
}

/**
 * For a delete's confirmation: whether it asks for the user's reason, and
 * what to do when the server refused a delete for want of one. The settings
 * may have changed since they were read; then `reaskAfter` notes that this
 * database asks after all and answers true, and the caller opens the
 * confirmation again, now with the reason - once, as a delete sent with a
 * reason is never refused for want of one.
 */
export function useDeleteReason(
  dbId: string | null | undefined,
  audit: DatabaseAuditSettings | undefined,
) {
  const [askedFor, setAskedFor] = useState<string | null>(null)
  const required = auditAsks(audit, 'audit.reason.delete') || (!!dbId && askedFor === dbId)
  const reaskAfter = useCallback(
    (err: unknown, reason: string | undefined) => {
      if (reason || !dbId || !isReasonRequired(err)) return false
      setAskedFor(dbId)
      return true
    },
    [dbId],
  )
  return { required, reaskAfter }
}
