import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageSquareText } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isValidReason, normalizeReason } from '@/lib/reason'

interface ReasonFieldProps {
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
}

/**
 * The required reason (Server 20.0.0+), with the server's rule: 1 to 512
 * characters once trimmed, none of them a tab or an invisible character.
 * Text that breaks the rule is named under the field; the caller keeps its
 * button disabled until isValidReason holds.
 */
export function ReasonField({ value, onChange, autoFocus }: ReasonFieldProps) {
  const { t } = useTranslation()
  const id = useId()
  const hintId = useId()
  const invalid = normalizeReason(value) !== '' && !isValidReason(value)
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{t('reason.label')}</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoFocus={autoFocus}
        autoComplete="off"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? hintId : undefined}
      />
      {invalid && (
        <p id={hintId} className="text-destructive text-xs">
          {t('reason.invalid')}
        </p>
      )}
    </div>
  )
}

interface ReasonPromptProps {
  entryName: string
  entryType: string
  /** Offered in the field, for example the reason given when the entry was opened. */
  initialReason?: string
  /** The reason, trimmed and valid: only now may the entry's values be read. */
  onSubmit: (reason: string) => void
  /** Cancel, Esc, the backdrop and the close button all end up here. */
  onCancel: () => void
}

/**
 * Asks for the user's reason before a password or another protected value of
 * the entry is read, where the database asks for one (Server 20.0.0+), in the
 * words of the Windows client. Mount it only while a reason is wanted, so
 * that each opening starts from `initialReason`.
 */
export function ReasonPrompt({
  entryName,
  entryType,
  initialReason = '',
  onSubmit,
  onCancel,
}: ReasonPromptProps) {
  const { t } = useTranslation()
  const [reason, setReason] = useState(initialReason)
  const valid = isValidReason(reason)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (valid) onSubmit(normalizeReason(reason))
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-amber-50">
            <MessageSquareText className="h-5 w-5 text-amber-600" aria-hidden="true" />
          </div>
          <DialogTitle className="text-center">{t('reason.title')}</DialogTitle>
          <DialogDescription className="text-center">
            <span className="text-foreground font-medium">{entryName}</span>
            <br />
            {entryType}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-sm">{t('reason.revealMessage')}</p>
          <ReasonField value={reason} onChange={setReason} autoFocus />
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" className="flex-1" disabled={!valid}>
              {t('reason.continue')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
