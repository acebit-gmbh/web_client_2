import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { ApiError } from '@/api/client'
import { webauthnBegin } from '@/api/webauthn'
import { useWebAuthnLogin } from './useWebAuthnLogin'

// The keys themselves, so the test does not depend on the locale files; the rest
// of react-i18next stays real (the stores initialise i18next with it).
vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>()
  return { ...actual, useTranslation: () => ({ t: (key: string) => key }) }
})

vi.mock('@/api/webauthn', () => ({
  webauthnBegin: vi.fn(),
  webauthnComplete: vi.fn(),
}))

// A refused passkey sign-in: the sign-in sub-codes in the browser's language,
// every other refusal with the server's message.
describe('useWebAuthnLogin', () => {
  beforeEach(() => {
    vi.mocked(webauthnBegin).mockReset()
  })

  it.each([
    [400, 4017, 'm', 'login.signInMethodOff'],
    [401, 4015, 'm', 'login.alreadySignedIn'],
    [401, 401, 'Authentication failed.', 'Authentication failed.'],
    [400, 400, 'Bad request', 'Bad request'],
  ])('status %i, code %i, message %j -> %j', async (status, code, message, expected) => {
    vi.mocked(webauthnBegin).mockRejectedValue(new ApiError(status, code, message))
    const onSuccess = vi.fn()
    const onError = vi.fn()
    const { result } = renderHook(() => useWebAuthnLogin(onSuccess, onError))
    await act(async () => {
      await result.current.execute('alice')
    })
    expect(onError).toHaveBeenCalledWith(expected)
    expect(onSuccess).not.toHaveBeenCalled()
  })
})
