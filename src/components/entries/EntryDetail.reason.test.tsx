import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@/i18n'
import { EntryDetail } from './EntryDetail'
import { getEntry } from '@/api/entries'
import { getDatabase } from '@/api/databases'
import { ApiError } from '@/api/client'
import { useNavigationStore } from '@/stores/navigationStore'
import { useSecondPasswordStore } from '@/stores/secondPasswordStore'
import { useRevealReasonStore } from '@/stores/revealReasonStore'
import type { DatabaseCompact, EntryCompact, EntryDetail as FullEntry } from '@/api/types'

vi.mock('@/api/entries', () => ({ getEntry: vi.fn(), getEntryOtp: vi.fn() }))
vi.mock('@/api/databases', () => ({ getDatabase: vi.fn(), listDatabases: vi.fn() }))

const getEntryMock = vi.mocked(getEntry)
const getDatabaseMock = vi.mocked(getDatabase)

const LOGIN = 'ops-user'
const REASON = 'Ticket 4711: password rotation'

function compact(extra: Partial<EntryCompact> = {}): EntryCompact {
  return {
    type: 'password',
    id: 'e1',
    name: 'Root account',
    has_second_pass: false,
    icon: 'ico0.svg',
    updated_at: '2026-01-01T00:00:00Z',
    login: '',
    url: '',
    ...extra,
  }
}

function full(extra: Partial<FullEntry> = {}): FullEntry {
  return {
    path: [],
    type: 'password',
    id: 'e1',
    name: 'Root account',
    has_second_pass: false,
    icon: 'ico0.svg',
    updated_at: '2026-01-01T00:00:00Z',
    login: LOGIN,
    pass: 'secret-value',
    ...extra,
  }
}

function database(audit?: Record<string, unknown>): DatabaseCompact {
  return {
    id: 'db',
    name: 'Operations',
    description: '',
    updated_at: '2026-01-01T00:00:00Z',
    ...(audit ? { audit } : {}),
  }
}

const ASKS = {
  'audit.log_secret_access': false,
  'audit.reason.delete': false,
  'audit.reason.reveal': true,
}
const ASKS_NOT = { ...ASKS, 'audit.reason.reveal': false }

let queryClient: QueryClient

const noop = () => {}

/** Mounts the detail the way VaultPage does: only while an entry is selected, keyed by it. */
function Harness({ item }: { item: EntryCompact }) {
  const selected = useNavigationStore((s) => s.selectedEntryId)
  if (!selected) return null
  return (
    <EntryDetail
      key={selected}
      dbId="db"
      compactEntry={selected === item.id ? item : undefined}
      onEdit={noop}
      onMove={noop}
      onDelete={noop}
    />
  )
}

function ui(item: EntryCompact) {
  return (
    <QueryClientProvider client={queryClient}>
      <Harness item={item} />
    </QueryClientProvider>
  )
}

function renderDetail(item: EntryCompact) {
  useNavigationStore.getState().selectEntry(item.id)
  return render(ui(item))
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const reasonPrompt = () => screen.queryByRole('dialog', { name: 'Reason required' })
/** Waits for the prompt: the settings are answered asynchronously. */
const promptShown = () => screen.findByRole('dialog', { name: 'Reason required' })
const continueButton = () => screen.getByRole('button', { name: 'Continue' })

async function giveReason(text: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: text } })
  })
  await act(async () => {
    fireEvent.click(continueButton())
  })
  await settle()
}

beforeEach(() => {
  getEntryMock.mockReset()
  getDatabaseMock.mockReset()
  useSecondPasswordStore.getState().clearAll()
  useRevealReasonStore.setState({ reasons: new Map() })
  useNavigationStore.getState().setDatabase('db')
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})

describe('EntryDetail and the reason for reading an entry', () => {
  it('asks for the reason before the entry is read, and reads it with the reason', async () => {
    getDatabaseMock.mockResolvedValue(database(ASKS))
    getEntryMock.mockResolvedValue(full())
    renderDetail(compact())
    expect(await promptShown()).toBeInTheDocument()
    expect(screen.getByText(/each time a password or another protected value/)).toBeInTheDocument()
    expect(continueButton()).toBeDisabled()
    expect(getEntryMock).not.toHaveBeenCalled()
    expect(screen.queryByText(LOGIN)).not.toBeInTheDocument()

    await giveReason(`  ${REASON}  `)

    expect(getEntryMock).toHaveBeenCalledTimes(1)
    // trimmed, and only after the prompt
    expect(getEntryMock).toHaveBeenCalledWith('db', 'e1', undefined, REASON)
    expect(await screen.findByText(LOGIN)).toBeInTheDocument()
    expect(reasonPrompt()).not.toBeInTheDocument()
  })

  it('keeps Continue disabled for text the server would refuse', async () => {
    getDatabaseMock.mockResolvedValue(database(ASKS))
    renderDetail(compact())
    await promptShown()

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Reason (required)'), {
        target: { value: 'x'.repeat(513) },
      })
    })
    expect(continueButton()).toBeDisabled()
    expect(screen.getByText(/up to 512 characters/)).toBeInTheDocument()
    expect(getEntryMock).not.toHaveBeenCalled()
  })

  it('opens nothing when the reason is cancelled', async () => {
    getDatabaseMock.mockResolvedValue(database(ASKS))
    renderDetail(compact())
    expect(await promptShown()).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    })
    await settle()

    expect(useNavigationStore.getState().selectedEntryId).toBeNull()
    expect(getEntryMock).not.toHaveBeenCalled()
  })

  it('reads at once, without a reason, where the database asks for none', async () => {
    getDatabaseMock.mockResolvedValue(database(ASKS_NOT))
    getEntryMock.mockResolvedValue(full())
    renderDetail(compact())

    expect(await screen.findByText(LOGIN)).toBeInTheDocument()
    expect(getEntryMock).toHaveBeenCalledWith('db', 'e1', undefined, undefined)
    expect(reasonPrompt()).not.toBeInTheDocument()
  })

  it('reads nothing until the settings are known', async () => {
    let answer: (db: DatabaseCompact) => void = () => {}
    getDatabaseMock.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    getEntryMock.mockResolvedValue(full())
    renderDetail(compact())
    await settle()

    expect(getDatabaseMock).toHaveBeenCalledTimes(1)
    expect(getEntryMock).not.toHaveBeenCalled()
    expect(reasonPrompt()).not.toBeInTheDocument()

    await act(async () => answer(database(ASKS)))
    expect(await promptShown()).toBeInTheDocument()
    expect(getEntryMock).not.toHaveBeenCalled()
  })

  it('asks for the reason when the server asks for one the settings did not, and reads once more', async () => {
    // An older answer without audit: no reason is asked at first.
    getDatabaseMock.mockResolvedValue(database())
    getEntryMock
      .mockRejectedValueOnce(new ApiError(403, 403, 'Please give a reason.', 'reason required'))
      .mockResolvedValueOnce(full())
    renderDetail(compact())

    expect(await screen.findByRole('dialog', { name: 'Reason required' })).toBeInTheDocument()
    expect(getEntryMock).toHaveBeenCalledTimes(1)
    expect(getEntryMock).toHaveBeenLastCalledWith('db', 'e1', undefined, undefined)
    expect(screen.queryByText('Please give a reason.')).not.toBeInTheDocument()

    await giveReason(REASON)

    expect(getEntryMock).toHaveBeenCalledTimes(2)
    expect(getEntryMock).toHaveBeenLastCalledWith('db', 'e1', undefined, REASON)
    expect(await screen.findByText(LOGIN)).toBeInTheDocument()
  })

  it('asks again, and reads again, when the entry is opened again', async () => {
    getDatabaseMock.mockResolvedValue(database(ASKS))
    getEntryMock.mockResolvedValue(full())
    const item = compact()
    const { rerender } = renderDetail(item)
    await promptShown()
    await giveReason(REASON)
    expect(await screen.findByText(LOGIN)).toBeInTheDocument()
    expect(getEntryMock).toHaveBeenCalledTimes(1)

    await act(async () => useNavigationStore.getState().selectEntry(null))
    rerender(ui(item))
    expect(useRevealReasonStore.getState().getReason('db', 'e1')).toBeUndefined()

    await act(async () => useNavigationStore.getState().selectEntry('e1'))
    rerender(ui(item))
    expect(await promptShown()).toBeInTheDocument()
    expect(screen.queryByText(LOGIN)).not.toBeInTheDocument()
    expect(getEntryMock).toHaveBeenCalledTimes(1)

    await giveReason('Second look')
    expect(getEntryMock).toHaveBeenCalledTimes(2)
    expect(getEntryMock).toHaveBeenLastCalledWith('db', 'e1', undefined, 'Second look')
  })
})
