/**
 * Lightweight error reporting.
 *
 * If SENTRY_DSN is set, exceptions are shipped to Sentry via its Envelope REST
 * endpoint using plain fetch (no @sentry/* dependency needed — keeps the bundle
 * small and avoids native build steps). Otherwise we fall back to a structured
 * console line so we never rely on bare, unlabelled console.error calls.
 *
 *   SENTRY_DSN=https://<publicKey>@<host>/<projectId>
 */

interface ReportContext {
  route?: string
  [k: string]: unknown
}

interface ParsedDsn {
  ingestUrl: string
  publicKey: string
}

function parseDsn(dsn: string): ParsedDsn | null {
  try {
    // Format: https://<publicKey>@<host>[:port]/<projectId>
    const u = new URL(dsn)
    const publicKey = u.username
    const projectId = u.pathname.replace(/^\//, '')
    if (!publicKey || !projectId) return null
    const host = u.host
    const ingestUrl = `${u.protocol}//${host}/api/${projectId}/envelope/`
    return { ingestUrl, publicKey }
  } catch {
    return null
  }
}

const dsn = process.env.SENTRY_DSN
const parsed = dsn ? parseDsn(dsn) : null

async function sendToSentry(err: Error, context: ReportContext): Promise<void> {
  if (!parsed) return
  const eventId = crypto.randomUUID().replace(/-/g, '')
  const sentAt = new Date().toISOString()
  const header = JSON.stringify({ event_id: eventId, sent_at: sentAt })
  const itemHeader = JSON.stringify({ type: 'event' })
  const event = JSON.stringify({
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: 'node',
    level: 'error',
    environment: process.env.NODE_ENV ?? 'development',
    tags: context.route ? { route: context.route } : undefined,
    extra: context,
    exception: {
      values: [
        {
          type: err.name || 'Error',
          value: err.message || String(err),
          stacktrace: err.stack ? { frames: [] } : undefined,
        },
      ],
    },
  })
  const body = `${header}\n${itemHeader}\n${event}\n`
  try {
    await fetch(parsed.ingestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=go-sensei/1.0, sentry_key=${parsed.publicKey}`,
      },
      body,
      signal: AbortSignal.timeout(2000),
    })
  } catch {
    // Reporting must never throw into the request path.
  }
}

/**
 * Report an error. Non-blocking for the caller in practice — Sentry delivery is
 * fire-and-forget; the console fallback is synchronous and cheap.
 */
export function reportError(error: unknown, context: ReportContext = {}): void {
  const err = error instanceof Error ? error : new Error(String(error))
  // Structured, greppable console line (replaces bare console.error).
  console.error(
    JSON.stringify({
      level: 'error',
      msg: err.message,
      name: err.name,
      ...context,
      stack: err.stack,
    }),
  )
  if (parsed) {
    // Fire-and-forget; do not await in the hot path.
    void sendToSentry(err, context)
  }
}

/** Structured warning (used for degraded-but-recoverable conditions). */
export function reportWarning(message: string, context: ReportContext = {}): void {
  console.warn(JSON.stringify({ level: 'warn', msg: message, ...context }))
}
