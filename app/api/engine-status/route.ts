import { NextResponse } from 'next/server'
import { getEngineStatus } from '@/lib/katago/engine-status'

/**
 * Reports whether real neural engines are usable and whether the deep-neural
 * path is the default. Powers the GPU/deep-NN switch + Leela alternative
 * in the UI. `defaultDeep` is true when REAL_ANALYSIS=1 OR a CUDA GPU
 * is auto-detected (the 野狐-style auto switch).
 */
export async function GET() {
  const status = getEngineStatus()
  return NextResponse.json(status)
}
