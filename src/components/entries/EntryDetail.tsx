import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Star, Pencil, FolderInput, Trash2, RotateCw, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { EntryIcon } from './EntryIcon'
import { EntryTypeRouter } from './EntryTypeRouter'
import { OneTimeCodeField } from './OneTimeCodeField'
import { ConditionalAccessPrompt } from './ConditionalAccessPrompt'
import { SecondPasswordPrompt } from '@/components/common/SecondPasswordPrompt'
import { ReasonPrompt } from '@/components/common/ReasonPrompt'
import { useEntry } from '@/hooks/useEntry'
import { useDatabaseAudit } from '@/hooks/useDatabaseAudit'
import { useNavigationStore } from '@/stores/navigationStore'
import { useSecondPasswordStore } from '@/stores/secondPasswordStore'
import { useRevealReasonStore } from '@/stores/revealReasonStore'
import { getEntry } from '@/api/entries'
import { describeEntryReadError, ERRCODE_INVALID_SECOND_PASS } from '@/lib/apiErrors'
import { auditAsks, isReasonRequired } from '@/lib/reason'
import { formatCalendarDay, isCalendarDayPast } from '@/lib/entryDates'
import {
  needsAnswer,
  pendingWarning,
  warningIdentity,
  warningMessageText,
} from '@/lib/conditionalAccess'
import type { ApiError } from '@/api/client'
import type { EntryCompact } from '@/api/types'

interface EntryDetailProps {
  dbId: string
  compactEntry?: EntryCompact
  onEdit?: () => void
  onMove?: () => void
  onDelete?: () => void
}

export function EntryDetail({ dbId, compactEntry, onEdit, onMove, onDelete }: EntryDetailProps) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const entryId = compactEntry?.id ?? null
  const selectEntry = useNavigationStore((s) => s.selectEntry)

  // The second-password store is the single source of truth — keeping a local
  // copy in this component is what allowed a stale password from a previously
  // viewed entry to be sent on a different entry's request.
  const secondPassword = useSecondPasswordStore((s) => s.getSecondPassword(entryId ?? ''))
  const setSecondPassword = useSecondPasswordStore((s) => s.setSecondPassword)
  const clearSecondPassword = useSecondPasswordStore((s) => s.clearSecondPassword)
  // A link can require its target's password even when its own compact flag is false.
  // Keep an observed requirement when a rejected cached password is cleared.
  const [secondPasswordRequiredFor, setSecondPasswordRequiredFor] = useState<string | null>(null)

  // Conditional access (Server 20.0.0+). A confirm or verify warning is
  // answered BEFORE anything reads the entry: before useEntry, and before the
  // second-password prompt, whose check is itself a full read. The listing
  // already carries the warning, so no request is needed to know it. What was
  // answered lives here and nowhere else - this component is keyed by the
  // selected entry, so selecting it again asks again.
  const [answeredWarnings, setAnsweredWarnings] = useState<string[]>([])
  const listedWarning = compactEntry?.warning
  const mustAnswerListed = needsAnswer(listedWarning, answeredWarnings)

  // The user's reason (Server 20.0.0+). Where the database asks for one
  // before a value is shown, it is asked after the warning and before the
  // second password - whose check is a full read too -, and nothing is read
  // until the database's settings are known. The reason serves this opening
  // of the entry: the edit form reads with it and the one-time code offers
  // it, and it is dropped when the entry is closed.
  const { audit, pending: auditPending } = useDatabaseAudit(dbId)
  const reason = useRevealReasonStore((s) => (entryId ? s.getReason(dbId, entryId) : undefined))
  const setReason = useRevealReasonStore((s) => s.setReason)
  // The server asked for a reason that the settings read earlier did not ask for.
  const [reasonAskedFor, setReasonAskedFor] = useState<string | null>(null)
  const reasonAsked =
    auditAsks(audit, 'audit.reason.reveal') || (!!entryId && reasonAskedFor === entryId)
  const needsReason = reasonAsked && !reason

  const needsSecondPassword =
    (!!compactEntry?.has_second_pass || (!!entryId && secondPasswordRequiredFor === entryId)) && !secondPassword
  const { data: entry, isLoading, error, refetch } = useEntry(
    dbId,
    needsSecondPassword || mustAnswerListed || needsReason || auditPending ? null : entryId,
    secondPassword,
    reason,
  )

  // The listing can be minutes old. A blocking warning in the entry as read
  // that was not answered - a changed one, or one the listing did not have
  // yet - keeps the content hidden until it is answered too.
  const warningToAnswer = pendingWarning(listedWarning, entry?.warning, answeredWarnings)
  // Shown above the content: an info warning at once (it never blocks), a
  // confirm or verify one once it has been answered.
  const shownWarning = warningToAnswer ? null : entry ? entry.warning : listedWarning

  // The prompt is open exactly when the entry needs unlocking — derived from
  // store state, no local mirror to drift (cancelling deselects the entry,
  // which unmounts this component). It waits for the warning to be answered,
  // and for the reason.
  const showReasonPrompt = needsReason && !warningToAnswer && !auditPending
  const showSecondPasswordPrompt =
    needsSecondPassword && !warningToAnswer && !needsReason && !auditPending

  // Refused for want of a reason: ask for one, and read again with it - once,
  // as a read with a reason is never refused for want of one.
  if (isReasonRequired(error) && !reason && entryId && reasonAskedFor !== entryId) {
    setReasonAskedFor(entryId)
  }

  // Closing the entry (this component is keyed by it) drops the reason and
  // what was read with it, so the next opening asks again and reads again.
  useEffect(() => {
    if (!entryId) return
    return () => {
      const store = useRevealReasonStore.getState()
      if (store.getReason(dbId, entryId) === undefined) return
      store.clearReason(dbId, entryId)
      queryClient.removeQueries({ queryKey: ['entry', dbId, entryId] })
    }
  }, [dbId, entryId, queryClient])

  // A protected link target may first reveal its password requirement here.
  // Remember it and drop any rejected cached password and errored query, so
  // the prompt also reopens if the server's second-password cache expires.
  // Only 4031 means "wrong second password" (19.x and 20.x alike); a plain
  // 403 (no permission, sealed) must not throw the password away and re-ask.
  const apiError = error as ApiError | null
  const isWrongPassword =
    apiError?.status === 403 && apiError.code === ERRCODE_INVALID_SECOND_PASS
  if (isWrongPassword && entryId && secondPasswordRequiredFor !== entryId) {
    setSecondPasswordRequiredFor(entryId)
  }
  useEffect(() => {
    if (isWrongPassword && entryId) {
      clearSecondPassword(entryId)
      queryClient.removeQueries({ queryKey: ['entry', dbId, entryId] })
    }
  }, [isWrongPassword, entryId, dbId, clearSecondPassword, queryClient])

  // Verify the candidate password against the server before caching it. The
  // thrown ApiError on a wrong password surfaces inside the prompt (which owns
  // the inline error + field-clear); caching the password flips
  // needsSecondPassword off, which closes the prompt.
  async function handleSecondPasswordSubmit(password: string) {
    if (!entryId || mustAnswerListed || needsReason) return
    try {
      await getEntry(dbId, entryId, password, reason)
    } catch (err) {
      // The database asks for a reason after all: the reason prompt takes
      // this one's place, and the second password is asked again after it.
      if (!reason && isReasonRequired(err)) {
        setReasonAskedFor(entryId)
        return
      }
      throw err
    }
    setSecondPassword(entryId, password)
  }

  function handleWarningAnswered() {
    if (!warningToAnswer) return
    const identity = warningIdentity(warningToAnswer)
    setAnsweredWarnings((answered) => [...answered, identity])
  }

  if (!compactEntry) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground">
        {t('entry.selectEntry')}
      </div>
    )
  }

  const tags = (entry?.tags ?? compactEntry.tags ?? '').split(',').filter(Boolean)
  const typeName = t(`entryType.${compactEntry.type}`, compactEntry.type.replace('_', ' '))
  const category = entry?.category ?? compactEntry.category
  const hasMetadata =
    tags.length > 0 || entry?.expires_at || entry?.comments || entry?.importance || category
  // Check if the type-specific section has any visible fields
  const hasTypeFields = !!(entry?.login || entry?.pass || entry?.url ||
    entry?.credit_card || entry?.license || entry?.identity ||
    entry?.information?.text || entry?.banking || entry?.rdp ||
    entry?.putty || entry?.teamviewer || entry?.document ||
    entry?.encrypted_file || entry?.certificate ||
    entry?.passkey || entry?.has_otp ||
    (entry?.custom_fields && entry.custom_fields.length > 0))

  return (
    <div className="lg:flex lg:h-full lg:flex-col">
      <div className="p-4 lg:flex-1">
        {/* Header — large icon + name + type */}
        <div className="mb-4 flex items-start gap-3">
          <EntryIcon
            type={compactEntry.type}
            icon={compactEntry.icon}
            databaseIcon={compactEntry.database_icon}
            dbId={dbId}
            className="h-10 w-10"
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold leading-tight">{compactEntry.name}</h2>
            <p className="text-sm text-muted-foreground">{typeName}</p>
          </div>
        </div>

        <Separator className="mb-4" />

        {/* Conditional access (Server 20.0.0+) - rendered from data, not a toast from an effect */}
        {shownWarning && (
          <Alert className="mb-4 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>{t('entry.conditionalAccess.title')}</AlertTitle>
            <AlertDescription className="break-words whitespace-pre-wrap text-current">
              {warningMessageText(shownWarning)}
            </AlertDescription>
          </Alert>
        )}

        {/* Content - withheld while a warning waits for an answer */}
        {warningToAnswer ? null : isLoading || auditPending ? (
          <div className="space-y-4">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-6 w-full" />
          </div>
        ) : error && !needsSecondPassword ? (
          <div className="space-y-3">
            <div className="text-sm text-destructive">{describeEntryReadError(error, t)}</div>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => refetch()}>
              <RotateCw className="h-3.5 w-3.5" />
              {t('common.retry')}
            </Button>
          </div>
        ) : entry ? (
          <div className="space-y-4">
            {/* Type-specific fields */}
            <EntryTypeRouter entry={entry} />

            {/* One-time code (Server 20.0.0+) - fetched only when the user asks for it */}
            {entry.has_otp === true && (
              <OneTimeCodeField
                dbId={dbId}
                entryId={entry.id}
                entryName={compactEntry.name}
                entryType={typeName}
                reasonAsked={reasonAsked}
              />
            )}

            {/* Metadata section — separator only if type fields were shown */}
            {hasMetadata && (
              <>
                {hasTypeFields && <Separator />}

                {/* Importance — always show */}
                {entry.importance && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {t('entry.importance')}
                    </div>
                    <div className="flex items-center gap-1 text-sm">
                      {entry.importance === 'high' && <Star className="h-4 w-4 text-red-500" />}
                      <span className={entry.importance === 'high' ? 'text-red-500' : ''}>
                        {entry.importance.charAt(0).toUpperCase() + entry.importance.slice(1)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Category */}
                {category && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {t('entry.category')}
                    </div>
                    <div className="text-sm">{category}</div>
                  </div>
                )}

                {/* Tags */}
                {tags.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {t('entry.tags')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => (
                        <Badge key={tag} variant="secondary">
                          {tag.trim()}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Expires */}
                {entry.expires_at && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {t('entry.expires')}
                    </div>
                    {/* expires_at names a calendar day: shown as that day, expired once the
                        user's own day is past it (src/lib/entryDates.ts) */}
                    <div
                      className={`text-sm ${isCalendarDayPast(entry.expires_at) ? 'text-red-500' : ''}`}
                    >
                      {formatCalendarDay(entry.expires_at, i18n.language)}
                      {isCalendarDayPast(entry.expires_at) && ` (${t('entry.expired')})`}
                    </div>
                  </div>
                )}

                {/* Comments */}
                {entry.comments && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {t('entry.comments')}
                    </div>
                    <div className="whitespace-pre-wrap text-sm">{entry.comments}</div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : null}
      </div>

      {/* Action buttons — pinned to bottom on desktop, inline on mobile */}
      {entry && !warningToAnswer && (onEdit || onMove || onDelete) && (
        <div className="px-4 pb-4 lg:shrink-0 lg:border-t lg:p-4">
          <div className="flex gap-2">
            {onEdit && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={onEdit}>
                <Pencil className="h-3.5 w-3.5" />
                {t('common.edit')}
              </Button>
            )}
            {onMove && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={onMove}>
                <FolderInput className="h-3.5 w-3.5" />
                {t('common.move')}
              </Button>
            )}
            {onDelete && (
              <Button variant="outline" size="sm" className="gap-1.5 text-destructive hover:text-destructive" onClick={onDelete}>
                <Trash2 className="h-3.5 w-3.5" />
                {t('common.delete')}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Conditional-access prompt - before the entry is read, and before the second password */}
      {warningToAnswer && (
        <ConditionalAccessPrompt
          key={warningIdentity(warningToAnswer)}
          warning={warningToAnswer}
          entryName={compactEntry.name}
          entryType={typeName}
          onConfirm={handleWarningAnswered}
          onCancel={() => selectEntry(null)}
        />
      )}

      {/* Reason prompt (Server 20.0.0+) - after the warning, before the second password */}
      {showReasonPrompt && entryId && (
        <ReasonPrompt
          entryName={compactEntry.name}
          entryType={typeName}
          onSubmit={(given) => setReason(dbId, entryId, given)}
          onCancel={() => selectEntry(null)}
        />
      )}

      {/* Second password prompt */}
      {compactEntry && (
        <SecondPasswordPrompt
          open={showSecondPasswordPrompt}
          onClose={() => selectEntry(null)}
          entryName={compactEntry.name}
          entryType={typeName}
          onSubmit={handleSecondPasswordSubmit}
        />
      )}
    </div>
  )
}
