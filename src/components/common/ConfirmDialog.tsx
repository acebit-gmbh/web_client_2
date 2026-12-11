import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ReasonField } from '@/components/common/ReasonPrompt'
import { isValidReason, normalizeReason } from '@/lib/reason'

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  /** `reason`: the user's reason, trimmed, where `reasonRequired` asked for one. */
  onConfirm: (reason?: string) => void
  /**
   * Server 20.0.0+: the database asks for the user's reason before anything
   * is deleted. The dialog then has a required reason field, in the words of
   * the Windows client, and the button waits for a valid reason.
   */
  reasonRequired?: boolean
  title: string
  description: string
  confirmLabel?: string
  destructive?: boolean
  /** Custom icon element to display above the title */
  icon?: React.ReactNode
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  destructive = false,
  icon,
  reasonRequired = false,
}: ConfirmDialogProps) {
  const { t } = useTranslation()
  // Every opening starts with an empty field: a reason belongs to one action.
  const [reason, setReason] = useState('')
  const close = () => {
    setReason('')
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && close()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          {(destructive || icon) && (
            <div className={`mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full ${destructive ? 'bg-red-50 dark:bg-red-950' : 'bg-amber-50 dark:bg-amber-950'}`}>
              {icon ?? <AlertTriangle className="h-5 w-5 text-destructive" />}
            </div>
          )}
          <DialogTitle className="text-center">{title}</DialogTitle>
          <DialogDescription className="text-center">{description}</DialogDescription>
        </DialogHeader>
        {reasonRequired && (
          <div className="space-y-3">
            <p className="text-sm">{t('reason.deleteMessage')}</p>
            <ReasonField value={reason} onChange={setReason} autoFocus />
          </div>
        )}
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            className="flex-1"
            disabled={reasonRequired && !isValidReason(reason)}
            onClick={() => {
              onConfirm(reasonRequired ? normalizeReason(reason) : undefined)
              close()
            }}
          >
            {confirmLabel ?? t('common.delete')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
