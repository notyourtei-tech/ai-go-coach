import { afterEach, describe, expect, it, vi } from 'vitest'
import { engineAvailable, resolveKataGoModel } from '@/lib/katago/engines'

afterEach(() => vi.unstubAllEnvs())

describe('server engine paths', () => {
  it('requires both configured paths and never starts a process during discovery', () => {
    // Use existing files as stand-ins. The availability probe only checks existence.
    vi.stubEnv('KATAGO_PATH', process.execPath)
    vi.stubEnv('KATAGO_MODEL', 'examples/handicap.sgf')
    expect(resolveKataGoModel()).toBe('examples/handicap.sgf')
    expect(engineAvailable('katago')).toBe(true)
    vi.stubEnv('KATAGO_MODEL', 'examples/missing-model.bin')
    expect(engineAvailable('katago')).toBe(false)
    vi.stubEnv('KATAGO_MODEL', 'examples/handicap.sgf')
    vi.stubEnv('KATAGO_PATH', 'examples/missing-katago')
    expect(engineAvailable('katago')).toBe(false)
  })

  it('resolves the packaged model when no override is set', () => {
    vi.stubEnv('KATAGO_MODEL', undefined)
    expect(resolveKataGoModel().replaceAll('\\', '/')).toMatch(/katago\/model-small\.bin\.gz$/)
    vi.stubEnv('LEELA_WEIGHTS', 'examples/missing-weights')
    expect(engineAvailable('leela')).toBe(false)
  })
})
