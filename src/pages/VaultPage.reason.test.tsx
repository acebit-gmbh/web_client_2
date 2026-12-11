import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import '@/i18n'
import VaultPage from './VaultPage'
import { createEntry, deleteEntry, getEntry, uploadDocument } from '@/api/entries'
import { deleteFolder } from '@/api/folders'
import { getDatabase } from '@/api/databases'
import { ApiError } from '@/api/client'
import { useNavigationStore } from '@/stores/navigationStore'
import { useRevealReasonStore } from '@/stores/revealReasonStore'
import { useToastStore } from '@/stores/toastStore'
import type { DatabaseCompact, EntryCompact, EntryDetail as FullEntry } from '@/api/types'

// The vault page's own uses of the reason for deleting (Server 20.0.0+): the
// confirmations of deleting an entry and a folder, their second try once the
// server asks for a reason, the cleanup of an unfinished document upload, and
// the edit form's read with the reason the entry was opened with.

vi.mock('@/api/entries', async (original) => ({
  ...(await original<typeof import('@/api/entries')>()),
  createEntry: vi.fn(),
  uploadDocument: vi.fn(),
  deleteEntry: vi.fn(),
  getEntry: vi.fn(),
}))
vi.mock('@/api/folders', async (original) => ({
  ...(await original<typeof import('@/api/folders')>()),
  deleteFolder: vi.fn(),
}))
vi.mock('@/api/databases', async (original) => ({
  ...(await original<typeof import('@/api/databases')>()),
  getDatabase: vi.fn(),
}))
vi.mock('@/hooks/useVaultAppBar', () => ({ useVaultAppBar: vi.fn() }))
vi.mock('@/hooks/useDatabases', () => ({
  useDatabases: () => ({ data: { data: [{ id: 'db', name: 'Database' }] }, isLoading: false }),
}))
vi.mock('@/hooks/useChildren', () => ({
  useChildren: () => ({ data: { data: [], path: [], total: 0 }, isLoading: false }),
}))
vi.mock('@/hooks/useSearch', () => ({
  useSearch: () => ({ data: { data: [] }, isLoading: false }),
}))
vi.mock('@/hooks/useSessionWatchdog', () => ({ useSessionWatchdog: vi.fn() }))
vi.mock('@/hooks/useAutoLock', () => ({ useAutoLock: vi.fn() }))
vi.mock('@/components/layout/VaultShell', () => ({
  VaultShell: ({
    content,
    detail,
    infoPanel,
  }: {
    content: React.ReactNode
    detail: React.ReactNode
    infoPanel: React.ReactNode
  }) => (
    <>
      {content}
      {detail}
      {infoPanel}
    </>
  ),
}))
vi.mock('@/components/tree/FolderTree', () => ({ FolderTree: () => null }))
vi.mock('@/components/entries/EntryList', () => ({ EntryList: () => null }))
vi.mock('@/components/search/SearchResults', () => ({ SearchResults: () => null }))
vi.mock('@/components/common/CreateMenu', () => ({ CreateMenu: () => null }))
vi.mock('@/components/entries/InfoPanel', () => ({
  InfoPanel: ({ onDelete }: { onDelete?: () => void }) =>
    onDelete ? <button onClick={onDelete}>Delete this folder</button> : null,
}))
vi.mock('@/components/entries/EntryDetail', () => ({
  EntryDetail: ({ onDelete, onEdit }: { onDelete: () => void; onEdit: () => void }) => (
    <>
      <button onClick={onDelete}>Delete this entry</button>
      <button onClick={onEdit}>Edit this entry</button>
    </>
  ),
}))
vi.mock('@/components/entries/EntryFormDialog', () => ({
  EntryFormDialog: ({ entry }: { entry?: { name: string } }) => (
    <div>Edit form of {entry?.name}</div>
  ),
}))

const createEntryMock = vi.mocked(createEntry)
const uploadDocumentMock = vi.mocked(uploadDocument)
const deleteEntryMock = vi.mocked(deleteEntry)
const getEntryMock = vi.mocked(getEntry)
const deleteFolderMock = vi.mocked(deleteFolder)
const getDatabaseMock = vi.mocked(getDatabase)

const ASKS_DELETE = {
  'audit.log_secret_access': false,
  'audit.reason.delete': true,
  'audit.reason.reveal': false,
}
const CLEANUP = 'The upload of the document did not finish, so its empty entry is removed.'

function database(audit?: Record<string, unknown>): DatabaseCompact {
  return {
    id: 'db',
    name: 'Database',
    description: '',
    updated_at: '2026-01-01T00:00:00Z',
    ...(audit ? { audit } : {}),
  }
}

function reasonRequired() {
  return new ApiError(
    403,
    403,
    'Please give a reason. This database asks for one before anything is deleted.',
    'reason required',
  )
}

let queryClient: QueryClient

function renderPage() {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <VaultPage />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

/** The page has read the database's settings and drawn itself with them. */
async function settingsRead() {
  await waitFor(() => expect(queryClient.getQueryData(['database', 'db'])).toBeDefined())
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  useToastStore.getState().clear()
  useRevealReasonStore.setState({ reasons: new Map() })
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  useNavigationStore.getState().setDatabase('db')
  useNavigationStore.getState().setFolder('folder-1', 'Folder one')
  useNavigationStore.getState().selectEntry('e1')
  deleteEntryMock.mockResolvedValue(undefined)
  deleteFolderMock.mockResolvedValue(undefined)
})
afterEach(() => queryClient.clear())

describe('VaultPage and the reason for deleting', () => {
  it('asks for the reason before deleting an entry, and sends it', async () => {
    getDatabaseMock.mockResolvedValue(database(ASKS_DELETE))
    renderPage()
    await settingsRead()

    await userEvent.click(screen.getByRole('button', { name: 'Delete this entry' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Delete Entry')).toBeInTheDocument()
    const confirm = within(dialog).getByRole('button', { name: 'Delete' })
    expect(confirm).toBeDisabled()

    const field = within(dialog).getByLabelText('Reason (required)')
    await userEvent.type(field, '   ')
    expect(confirm).toBeDisabled()
    await userEvent.type(field, 'Left the company')
    expect(confirm).toBeEnabled()
    await userEvent.click(confirm)

    await waitFor(() =>
      expect(deleteEntryMock).toHaveBeenCalledWith('db', 'e1', undefined, 'Left the company'),
    )
    expect(deleteEntryMock).toHaveBeenCalledTimes(1)
  })

  it('asks for the reason before deleting a folder, and sends it', async () => {
    getDatabaseMock.mockResolvedValue(database(ASKS_DELETE))
    renderPage()
    await settingsRead()

    await userEvent.click(screen.getByRole('button', { name: 'Delete this folder' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Delete Folder')).toBeInTheDocument()
    const confirm = within(dialog).getByRole('button', { name: 'Delete' })
    expect(confirm).toBeDisabled()

    await userEvent.type(within(dialog).getByLabelText('Reason (required)'), 'Project closed')
    expect(confirm).toBeEnabled()
    await userEvent.click(confirm)

    await waitFor(() =>
      expect(deleteFolderMock).toHaveBeenCalledWith('db', 'folder-1', undefined, 'Project closed'),
    )
    expect(deleteFolderMock).toHaveBeenCalledTimes(1)
  })

  it('asks for the reason when the server asks for one, and deletes the entry with it', async () => {
    // Settings without audit, as an older server answers: no field at first.
    getDatabaseMock.mockResolvedValue(database())
    deleteEntryMock.mockRejectedValueOnce(reasonRequired()).mockResolvedValueOnce(undefined)
    renderPage()
    await settingsRead()

    await userEvent.click(screen.getByRole('button', { name: 'Delete this entry' }))
    const first = await screen.findByRole('dialog')
    expect(within(first).queryByLabelText('Reason (required)')).not.toBeInTheDocument()
    await userEvent.click(within(first).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deleteEntryMock).toHaveBeenCalledTimes(1))
    expect(deleteEntryMock).toHaveBeenLastCalledWith('db', 'e1', undefined, undefined)

    // The confirmation opens again, now with the reason, and no failure is reported.
    const field = await screen.findByLabelText('Reason (required)')
    expect(useToastStore.getState().toasts).toHaveLength(0)
    await userEvent.type(field, 'Duplicate entry')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }),
    )

    await waitFor(() => expect(deleteEntryMock).toHaveBeenCalledTimes(2))
    expect(deleteEntryMock).toHaveBeenLastCalledWith('db', 'e1', undefined, 'Duplicate entry')
  })

  it('asks for the reason when the server asks for one, and deletes the folder with it', async () => {
    getDatabaseMock.mockResolvedValue(database())
    deleteFolderMock.mockRejectedValueOnce(reasonRequired()).mockResolvedValueOnce(undefined)
    renderPage()
    await settingsRead()

    await userEvent.click(screen.getByRole('button', { name: 'Delete this folder' }))
    const first = await screen.findByRole('dialog')
    expect(within(first).queryByLabelText('Reason (required)')).not.toBeInTheDocument()
    await userEvent.click(within(first).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deleteFolderMock).toHaveBeenCalledTimes(1))
    expect(deleteFolderMock).toHaveBeenLastCalledWith('db', 'folder-1', undefined, undefined)

    const field = await screen.findByLabelText('Reason (required)')
    expect(useToastStore.getState().toasts).toHaveLength(0)
    await userEvent.type(field, 'Project closed')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }),
    )

    await waitFor(() => expect(deleteFolderMock).toHaveBeenCalledTimes(2))
    expect(deleteFolderMock).toHaveBeenLastCalledWith('db', 'folder-1', undefined, 'Project closed')
  })
})

describe('VaultPage: the cleanup of an unfinished upload and the reason for deleting', () => {
  const created: EntryCompact = {
    id: 'created',
    type: 'document',
    name: 'contract.pdf',
    has_second_pass: false,
    has_otp: false,
    updated_at: '2026-01-01T00:00:00Z',
  }

  async function uploadThatFails(container: HTMLElement) {
    createEntryMock.mockResolvedValue(created)
    uploadDocumentMock.mockRejectedValue(new ApiError(500, 500, 'The upload failed.'))
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['%PDF'], 'contract.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(uploadDocumentMock).toHaveBeenCalledTimes(1))
  }

  it('removes the empty entry for good with a reason of its own where the database asks for one', async () => {
    getDatabaseMock.mockResolvedValue(database(ASKS_DELETE))
    const { container } = renderPage()
    await settingsRead()

    await uploadThatFails(container)

    await waitFor(() =>
      expect(deleteEntryMock).toHaveBeenCalledWith('db', 'created', 'permanent', CLEANUP),
    )
    expect(deleteEntryMock).toHaveBeenCalledTimes(1)
  })

  it('removes the empty entry with its reason when the server asks for one', async () => {
    getDatabaseMock.mockResolvedValue(database())
    deleteEntryMock.mockRejectedValueOnce(reasonRequired()).mockResolvedValueOnce(undefined)
    const { container } = renderPage()
    await settingsRead()

    await uploadThatFails(container)

    await waitFor(() => expect(deleteEntryMock).toHaveBeenCalledTimes(2))
    expect(deleteEntryMock).toHaveBeenNthCalledWith(1, 'db', 'created', 'permanent', undefined)
    expect(deleteEntryMock).toHaveBeenNthCalledWith(2, 'db', 'created', 'permanent', CLEANUP)
  })
})

describe('VaultPage: the edit form and the reason for reading', () => {
  it('reads the entry for the edit form with the reason it was opened with', async () => {
    getDatabaseMock.mockResolvedValue(
      database({ ...ASKS_DELETE, 'audit.reason.delete': false, 'audit.reason.reveal': true }),
    )
    const entry: FullEntry = {
      path: [],
      type: 'password',
      id: 'e1',
      name: 'Root account',
      has_second_pass: false,
      icon: 'ico0.svg',
      updated_at: '2026-01-01T00:00:00Z',
      login: 'ops-user',
      pass: 'secret-value',
    }
    getEntryMock.mockResolvedValue(entry)
    useRevealReasonStore.getState().setReason('db', 'e1', 'Ticket 4711: password rotation')
    renderPage()
    await settingsRead()

    await userEvent.click(screen.getByRole('button', { name: 'Edit this entry' }))

    expect(await screen.findByText('Edit form of Root account')).toBeInTheDocument()
    expect(getEntryMock).toHaveBeenCalledWith(
      'db',
      'e1',
      undefined,
      'Ticket 4711: password rotation',
    )
  })
})
