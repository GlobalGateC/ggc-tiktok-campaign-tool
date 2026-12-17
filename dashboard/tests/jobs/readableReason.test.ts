import { describe, expect, test } from 'vitest'
import { readableReason } from '@/lib/jobs/runner'

describe('readableReason', () => {
  test('a low credit balance says the account needs a top up, and names no provider', () => {
    const text = readableReason(new Error('Clip 1: Your credit balance is too low to complete this request. Please top up your balance and try again.'))
    expect(text).toMatch(/out of credit/i)
    expect(text).toMatch(/top up/i)
    expect(text).toMatch(/Make again/i)
    expect(text).not.toMatch(/higgsfield|anthropic|google|clip 1/i)
  })

  test.each(['Insufficient credits', 'Payment required', 'not enough credit to start the clip'])('"%s" is also a credit problem', (message) => {
    expect(readableReason(new Error(message))).toMatch(/out of credit/i)
  })

  test('other errors keep the general message', () => {
    expect(readableReason(new Error('boom'))).toMatch(/Something went wrong/)
  })

  test('the content check message is unchanged', () => {
    expect(readableReason(new Error('rejected by moderation'))).toMatch(/content check/i)
  })
})
