import { describe, expect, it } from 'vitest'
import { clock, digits, spaced, when } from '../src/lib/format'
import { problemFrom, problemFromMedia } from '../src/lib/problems'

describe('numbers', () => {
  it('spaces a number out, even while it’s being typed', () => {
    expect(spaced('48219157')).toBe('4821 9157')
    expect(spaced('4821')).toBe('4821')
    expect(spaced('48219')).toBe('4821 9')
  })

  it('finds the number in whatever was pasted', () => {
    expect(digits('4821 9157')).toBe('48219157')
    expect(digits('https://pick-my-call-2.vercel.app/call/48219157')).toBe('48219157')
    expect(digits('482191579999')).toBe('48219157')
    expect(digits('hello')).toBe('')
  })
})

describe('times', () => {
  it('writes how long a call took', () => {
    expect(clock(0)).toBe('0:00')
    expect(clock(192_400)).toBe('3:12')
    expect(clock(3_661_000)).toBe('1:01:01')
    expect(clock(-50)).toBe('0:00')
  })

  it('writes when a call was, the way people say it', () => {
    const now = new Date(2026, 11, 27, 20, 0)
    const at = (day: number, hour: number, month = 11) => new Date(2026, month, day, hour, 5).toISOString()
    expect(when(at(27, 14), now)).toBe('14:05')
    expect(when(at(26, 23), now)).toBe('Yesterday, 23:05')
    expect(when(at(22, 9), now)).toBe('Tuesday, 09:05')
    expect(when(at(3, 9), now)).toBe('3 December, 09:05')
  })
})

describe('errors', () => {
  it.each([
    [{ message: 'no_such_number', code: 'P0001' }, 'no_such_number'],
    [{ message: 'no_line', code: 'P0001' }, 'signed_out'],
    [{ code: '23503', message: 'violates foreign key' }, 'signed_out'],
    [{ code: 'anonymous_provider_disabled' }, 'no_guests'],
    [{ code: 'PGRST202', message: 'Could not find the function' }, 'no_setup'],
    [{ message: 'TypeError: Failed to fetch' }, 'offline'],
    [{ message: 'anything else' }, 'unavailable'],
  ] as const)('turns %o into "%s"', (error, problem) => expect(problemFrom(error)).toBe(problem))

  it.each([
    [{ code: 'PERMISSION_DENIED' }, 'no_mic'],
    [{ name: 'NotAllowedError' }, 'no_mic'],
    [{ code: 'DEVICE_NOT_FOUND' }, 'no_mic_found'],
    [{ code: 'NOT_READABLE' }, 'mic_in_use'],
    [{ code: 'NETWORK_TIMEOUT' }, 'offline'],
    [null, 'unavailable'],
  ] as const)('turns Agora’s %o into "%s"', (error, problem) => expect(problemFromMedia(error)).toBe(problem))
})
