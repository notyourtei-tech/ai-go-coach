import { describe, it, expect } from 'vitest'
import { hashPassword, verifyPassword, isWeakPassword } from '@/lib/security/password'

describe('password hashing', () => {
  it('produces a scrypt-formatted hash', async () => {
    const h = await hashPassword('Str0ng!Pass')
    expect(h.startsWith('scrypt$')).toBe(true)
    expect(h.split('$')).toHaveLength(3)
  })

  it('verifies the correct password', async () => {
    const h = await hashPassword('Str0ng!Pass')
    expect(await verifyPassword('Str0ng!Pass', h)).toBe(true)
  })

  it('rejects a wrong password', async () => {
    const h = await hashPassword('Str0ng!Pass')
    expect(await verifyPassword('wrong', h)).toBe(false)
  })

  it('uses a unique salt per hash (no two hashes equal)', async () => {
    const a = await hashPassword('samePass1!')
    const b = await hashPassword('samePass1!')
    expect(a).not.toEqual(b)
  })

  it('never throws on malformed stored hash', async () => {
    expect(await verifyPassword('x', 'garbage')).toBe(false)
    expect(await verifyPassword('x', '')).toBe(false)
    expect(await verifyPassword('x', 'scrypt$onlyone')).toBe(false)
  })
})

describe('isWeakPassword', () => {
  it('flags short passwords', () => {
    expect(isWeakPassword('Ab1!')).toBe(true)
  })

  it('flags low-entropy passwords (only 2 classes)', () => {
    expect(isWeakPassword('alllowercase')).toBe(true)
    expect(isWeakPassword('lowercase123')).toBe(true)
  })

  it('accepts a strong password (3+ classes, len>=8)', () => {
    expect(isWeakPassword('Str0ng!Pass')).toBe(false)
    expect(isWeakPassword('abcDEF123')).toBe(false)
  })

  it('handles non-string input defensively', () => {
    // @ts-expect-error runtime guard test
    expect(isWeakPassword(undefined)).toBe(true)
  })
})
