const PREFIX = 'router-background-pings.'

/**
 * Filterable logs for background location / telemetry (Expo Metro, Xcode, `adb logcat | findstr router-background-pings`).
 */
export function bgPingLog(event: string, payload?: Record<string, unknown>): void {
  const key = PREFIX + event
  if (payload != null && Object.keys(payload).length > 0) {
    console.log(key, payload)
  } else {
    console.log(key)
  }
}
