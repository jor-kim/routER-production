/**
 * Decode PostGIS EWKB / WKB geography/geometry Point values for admin DB preview.
 * pg often returns these as Buffer → JSON `{ type: "Buffer", data: number[] }`.
 */

export type LatLng = { lat: number; lng: number }

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

/** Normalize API / pg values to bytes, or null if not binary-like. */
export function valueToWkbBytes(val: unknown): Uint8Array | null {
  if (val instanceof Uint8Array) return val
  if (typeof ArrayBuffer !== 'undefined' && val instanceof ArrayBuffer) return new Uint8Array(val)
  if (
    val &&
    typeof val === 'object' &&
    (val as { type?: string }).type === 'Buffer' &&
    Array.isArray((val as { data: number[] }).data)
  ) {
    return new Uint8Array((val as { data: number[] }).data)
  }
  if (typeof val === 'string') {
    const s = val.trim()
    if (s.startsWith('\\x') || s.startsWith('\\\\x')) {
      const hex = s.replace(/^\\+x/i, '').replace(/\\/g, '')
      if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) return hexToBytes(hex)
    }
    if (/^[0-9a-fA-F]+$/.test(s) && s.length >= 42 && s.length % 2 === 0) {
      return hexToBytes(s)
    }
  }
  return null
}

/**
 * Parse OGC WKB / PostGIS EWKB Point (XY), little or big endian.
 * Returns lon/lat (X/Y) for WGS84 geographic points.
 */
export function parseEwkbPointXY(buf: Uint8Array): LatLng | null {
  if (buf.length < 21) return null
  const le = buf[0] === 1
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const u32 = (o: number) => (le ? dv.getUint32(o, true) : dv.getUint32(o, false))
  const f64 = (o: number) => (le ? dv.getFloat64(o, true) : dv.getFloat64(o, false))

  let o = 1
  const gtype = u32(o)
  o += 4
  if (gtype & 0x20000000) o += 4 // SRID
  const base = gtype & 0xff
  if (base !== 1) return null // Point

  const x = f64(o)
  o += 8
  const y = f64(o)
  o += 8
  if (gtype & 0x00800000) o += 8 // Z
  if (gtype & 0x00400000) o += 8 // M

  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  if (Math.abs(x) > 180 || Math.abs(y) > 90) return null

  return { lng: x, lat: y }
}

export function tryDecodeGeographyValue(val: unknown): LatLng | null {
  const bytes = valueToWkbBytes(val)
  if (!bytes || bytes.length < 21) return null
  return parseEwkbPointXY(bytes)
}

export function formatLatLng(lat: number, lng: number, digits = 6): string {
  return `${lat.toFixed(digits)}, ${lng.toFixed(digits)}`
}
