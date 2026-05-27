const ENABLED =
  __DEV__ ||
  process.env.EXPO_PUBLIC_ROUTER_DEBUG_LOGS === '1' ||
  process.env.EXPO_PUBLIC_ROUTER_DEBUG_LOGS === 'true'

type DebugArg = string | number | boolean | null | undefined | object

function safeJson(v: DebugArg): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v == null) return String(v)
  try {
    return JSON.stringify(v)
  } catch {
    return '[unserializable]'
  }
}

export function dlog(tag: string, ...args: DebugArg[]): void {
  if (!ENABLED) return
  const msg = args.length > 0 ? args.map(safeJson).join(' ') : ''
  // Intentionally console.log so it shows up in adb logcat.
  // Keep a consistent prefix for filtering.
  console.log(`[routER:${tag}]${msg ? ' ' + msg : ''}`)
}

export function isDebugLoggingEnabled(): boolean {
  return ENABLED
}
