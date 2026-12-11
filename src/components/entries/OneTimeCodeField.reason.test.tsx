import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import '@/i18n'
import { OneTimeCodeField } from './OneTimeCodeField'
import { getEntryOtp } from '@/api/entries'
import { ApiError } from '@/api/client'
import { useSecondPasswordStore } from '@/stores/secondPasswordStore'
import { useRevealReasonStore } from '@/stores/revealReasonStore'
import type { EntryOtp } from '@/api/types'

vi.mock('@/api/entries', () => ({ getEntryOtp: vi.fn() }))

const getEntryOtpMock = vi.mocked(getEntryOtp)

const otp = (code = '012345'): EntryOtp => ({
  code,
  digits: code.length,
  period: 30,
  expires_in: 25,
  algorithm: 'SHA1',
})

const showButton = () => screen.getByRole('button', { name: 'Show code' })
const reasonPrompt = () => screen.queryByRole('dialog', { name: 'Reason required' })
const reasonInput = () => screen.getByLabelText('Reason (required)') as HTMLInputElement

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el)
  })
  await settle()
}

async function giveReason(text: string) {
  await act(async () => {
    fireEvent.change(reasonInput(), { target: { value: text } })
  })
  await click(screen.getByRole('button', { name: 'Continue' }))
}

beforeEach(() => {
  getEntryOtpMock.mockReset()
  useSecondPasswordStore.getState().clearAll()
  useRevealReasonStore.setState({ reasons: new Map() })
})

describe('OneTimeCodeField and the reason for reading', () => {
  it('asks for a reason at each click, offering the one the entry was opened with', async () => {
    useRevealReasonStore.getState().setReason('db', 'e1', 'Opened for ticket 4711')
    getEntryOtpMock.mockResolvedValue(otp('654321'))
    render(
      <OneTimeCodeField dbId="db" entryId="e1" entryName="Mail" entryType="Password" reasonAsked />,
    )

    await click(showButton())
    expect(reasonPrompt()).toBeInTheDocument()
    expect(reasonInput().value).toBe('Opened for ticket 4711')
    expect(getEntryOtpMock).not.toHaveBeenCalled()

    await giveReason('Sign-in to the mail server')
    expect(getEntryOtpMock).toHaveBeenCalledTimes(1)
    expect(getEntryOtpMock).toHaveBeenCalledWith(
      'db',
      'e1',
      undefined,
      'Sign-in to the mail server',
    )
    expect(screen.getByText('654 321')).toBeInTheDocument()

    // Hidden again, the next click asks again, offering the last reason.
    await click(screen.getByRole('button', { name: 'Hide code' }))
    await click(showButton())
    expect(reasonPrompt()).toBeInTheDocument()
    expect(reasonInput().value).toBe('Sign-in to the mail server')
    expect(getEntryOtpMock).toHaveBeenCalledTimes(1)
  })

  it('fetches nothing when the reason is cancelled', async () => {
    render(
      <OneTimeCodeField dbId="db" entryId="e1" entryName="Mail" entryType="Password" reasonAsked />,
    )
    await click(showButton())
    await click(screen.getByRole('button', { name: 'Cancel' }))

    expect(reasonPrompt()).not.toBeInTheDocument()
    expect(getEntryOtpMock).not.toHaveBeenCalled()
    expect(showButton()).toBeEnabled()
  })

  it('asks for the reason when the server asks for one, and fetches once more with it', async () => {
    getEntryOtpMock
      .mockRejectedValueOnce(new ApiError(403, 403, 'Please give a reason.', 'reason required'))
      .mockResolvedValueOnce(otp('000123'))
    render(<OneTimeCodeField dbId="db" entryId="e1" entryName="Mail" entryType="Password" />)

    await click(showButton())
    expect(getEntryOtpMock).toHaveBeenCalledTimes(1)
    expect(getEntryOtpMock).toHaveBeenLastCalledWith('db', 'e1', undefined, undefined)
    expect(reasonPrompt()).toBeInTheDocument()
    expect(screen.queryByText('Please give a reason.')).not.toBeInTheDocument()

    await giveReason('Audit check')
    expect(getEntryOtpMock).toHaveBeenCalledTimes(2)
    expect(getEntryOtpMock).toHaveBeenLastCalledWith('db', 'e1', undefined, 'Audit check')
    expect(screen.getByText('000 123')).toBeInTheDocument()
  })
})
