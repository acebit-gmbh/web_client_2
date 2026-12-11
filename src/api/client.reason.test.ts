import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ApiError, configureApi, type ApiBindings } from './client'
import { getEntry, deleteEntry } from './entries'
import { emptyRecycleBin } from './recyclebin'

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
}

const sentHeaders = (fetchMock: ReturnType<typeof vi.fn>, call: number) =>
  (fetchMock.mock.calls[call][1] as RequestInit).headers as Headers

describe('the user reason on the wire (X-PD-Reason)', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    configureApi({
      getContext: vi.fn(() => ({
        serverOrigin: 'https://pd.example.com:8714' as string,
        token: 'test-token' as string | null,
      })) as ApiBindings['getContext'],
      onActivity: vi.fn() as ApiBindings['onActivity'],
      onAuthFailure: vi.fn() as ApiBindings['onAuthFailure'],
    })
  })

  it('sends Base64 of the UTF-8 text, padded, in the examples of the API docs', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'e' }))
    await getEntry('d', 'e', undefined, 'Ticket 4711: password rotation')
    expect(sentHeaders(fetchMock, 0).get('X-PD-Reason')).toBe(
      'VGlja2V0IDQ3MTE6IHBhc3N3b3JkIHJvdGF0aW9u',
    )

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await deleteEntry('d', 'e', undefined, 'Prüfung der Zugangsdaten')
    expect(sentHeaders(fetchMock, 1).get('X-PD-Reason')).toBe(
      'UHLDvGZ1bmcgZGVyIFp1Z2FuZ3NkYXRlbg==',
    )
  })

  it('sends no X-PD-Reason without a reason', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'e' }))
    await getEntry('d', 'e')
    expect(sentHeaders(fetchMock, 0).has('X-PD-Reason')).toBe(false)

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await emptyRecycleBin('d')
    expect(sentHeaders(fetchMock, 1).has('X-PD-Reason')).toBe(false)
  })

  it('carries error.word of a refusal on the ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: 403,
            message: 'Please give a reason. This database asks for one before anything is deleted.',
            word: 'reason required',
          },
        },
        { status: 403 },
      ),
    )
    const err = await emptyRecycleBin('d').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(403)
    expect((err as ApiError).code).toBe(403)
    expect((err as ApiError).word).toBe('reason required')

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: 403, message: 'Access denied.' } }, { status: 403 }),
    )
    const plain = await emptyRecycleBin('d').catch((e: unknown) => e)
    expect((plain as ApiError).word).toBeUndefined()
  })
})
