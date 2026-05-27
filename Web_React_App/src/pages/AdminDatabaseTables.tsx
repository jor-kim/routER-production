import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { formatLatLng, tryDecodeGeographyValue, valueToWkbBytes } from '../lib/postgisWkb'
import { toErrorMessage } from '../lib/uiError'

function wkbToShortHex(val: unknown, maxLen = 128): string {
  const bytes = valueToWkbBytes(val)
  if (!bytes) return ''
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0')
    if (hex.length >= maxLen) break
  }
  return hex.length > maxLen ? `${hex.slice(0, maxLen)}…` : hex
}

function toSerializable(value: unknown, seen: WeakSet<object>, depth: number): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'function') return '[Function]'
  if (typeof value !== 'object') return String(value)

  const geo = tryDecodeGeographyValue(value)
  if (geo) {
    return {
      __lat_lng: `${formatLatLng(geo.lat, geo.lng)} (lat, lng)`,
      __wkb_hex_preview: wkbToShortHex(value),
    }
  }

  if (depth > 8) return '[MaxDepth]'
  if (seen.has(value as object)) return '[Circular]'
  seen.add(value as object)

  if (Array.isArray(value)) {
    return value.map((item) => toSerializable(item, seen, depth + 1))
  }

  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    try {
      out[k] = toSerializable(v, seen, depth + 1)
    } catch (err) {
      out[k] = `<<Error reading field: ${err instanceof Error ? err.message : String(err)}>>`
    }
  }
  return out
}

function safeStringify(value: unknown, spacing = 0): string {
  try {
    const serializable = toSerializable(value, new WeakSet<object>(), 0)
    return JSON.stringify(serializable, null, spacing)
  } catch (err) {
    return `<<Unserializable: ${err instanceof Error ? err.message : String(err)}>>`
  }
}

function rawCellString(val: unknown): string {
  if (val === null || val === undefined) return 'NULL'
  if (typeof val === 'object') return safeStringify(val)
  return String(val)
}

type LookupMaps = Record<string, Record<string, string>>

/** Table cell + tooltip: show lat,lng when value is PostGIS WKB / Buffer JSON. */
function formatCellDisplay(val: unknown): { display: string; title: string } {
  if (val === null || val === undefined) {
    return { display: 'NULL', title: 'NULL' }
  }
  const decoded = tryDecodeGeographyValue(val)
  if (decoded) {
    const raw = rawCellString(val)
    const coords = formatLatLng(decoded.lat, decoded.lng)
    return {
      display: coords,
      title: `${coords} (WKB → lat, lng)\n${raw}`,
    }
  }
  const binary = valueToWkbBytes(val)
  if (binary && binary.length >= 5) {
    const raw = rawCellString(val)
    return {
      display: raw.length > 120 ? `${raw.slice(0, 117)}…` : raw,
      title: raw,
    }
  }
  const display = typeof val === 'object' ? safeStringify(val) : String(val)
  return { display, title: display }
}

function cellDisplayForColumn(
  column: string,
  val: unknown,
  lookups: LookupMaps | undefined,
): { display: string; title: string } {
  if (column === 'offload_minutes') {
    if (val === null || val === undefined) return { display: '—', title: 'Not available' }
    const n = Number(val)
    if (!Number.isFinite(n)) return { display: '—', title: String(val) }
    return { display: `${Math.max(0, Math.round(n))} min`, title: String(n) }
  }
  if (val === null || val === undefined) {
    return { display: 'NULL', title: 'NULL' }
  }
  const rawKey = typeof val === 'string' ? val : String(val)
  const mapped = lookups?.[column]?.[rawKey]
  if (mapped) {
    return { display: mapped, title: rawKey }
  }
  return formatCellDisplay(val)
}

export function AdminDatabaseTables() {
  const { authFetch } = useAuth()
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const [loadingTables, setLoadingTables] = useState(true)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [error, setError] = useState('')
  const [tables, setTables] = useState<{ name: string; columns: string[] }[]>([])
  const [selected, setSelected] = useState<string>('')
  const [expandedRow, setExpandedRow] = useState<number | null>(null)
  const [jsonModalOpen, setJsonModalOpen] = useState(false)
  const [preview, setPreview] = useState<{
    name: string
    columns: string[]
    rows: Record<string, unknown>[]
    limit: number
    orderBy?: string | null
    lookups?: LookupMaps
  } | null>(null)

  const selectClass = isDark
    ? 'bg-white/10 border border-white/20 text-white'
    : 'bg-white border border-gray-300 text-gray-900'
  const thClass = isDark
    ? 'bg-white/5 text-white/70'
    : 'bg-gray-100 text-gray-700'
  const tdClass = isDark ? 'text-white/80' : 'text-gray-800'
  const rowHover = isDark ? 'hover:bg-white/5' : 'hover:bg-gray-50'
  const borderClass = isDark ? 'border-white/10' : 'border-gray-200'
  const optionStyle: CSSProperties = isDark
    ? { backgroundColor: '#16213e', color: '#ffffff' }
    : { backgroundColor: '#ffffff', color: '#111827' }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoadingTables(true)
      setError('')
      try {
        const resp = await authFetch('/admin/db/tables')
        if (!resp.ok) throw new Error((await resp.text()) || 'Failed to load tables')
        const payload = (await resp.json()) as { tables: { name: string; columns: string[] }[] }
        if (!cancelled) {
          setTables(payload.tables ?? [])
          setSelected(payload.tables?.[0]?.name ?? '')
        }
      } catch (err) {
        if (!cancelled) setError(toErrorMessage(err))
      } finally {
        if (!cancelled) setLoadingTables(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authFetch])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!selected) return
      setLoadingPreview(true)
      setError('')
      setExpandedRow(null)
      try {
        const resp = await authFetch(`/admin/db/tables/${encodeURIComponent(selected)}?limit=30`)
        if (!resp.ok) throw new Error((await resp.text()) || 'Failed to load table preview')
        const payload = (await resp.json()) as {
          name: string
          columns: string[]
          rows: Record<string, unknown>[]
          limit: number
          orderBy?: string | null
          lookups?: LookupMaps
        }
        if (!cancelled) setPreview(payload)
      } catch (err) {
        if (!cancelled) setError(toErrorMessage(err))
        if (!cancelled) setPreview(null)
      } finally {
        if (!cancelled) setLoadingPreview(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authFetch, selected])

  const tableCount = tables.length
  const previewRows = useMemo<Record<string, unknown>[]>(() => {
    if (!preview) return []
    if (preview.name !== 'routes') return preview.rows ?? []
    return (preview.rows ?? []).map((row): Record<string, unknown> => {
      const endTravel = row.end_travel_time ? new Date(String(row.end_travel_time)).getTime() : NaN
      const dropped = row.dropped_off_patient_time ? new Date(String(row.dropped_off_patient_time)).getTime() : NaN
      const offloadMinutes =
        Number.isFinite(endTravel) && Number.isFinite(dropped)
          ? Math.max(0, Math.round((dropped - endTravel) / 60000))
          : null
      return { ...row, offload_minutes: offloadMinutes }
    })
  }, [preview])
  const previewColumns = useMemo(() => {
    if (!preview) return []
    if (preview.name !== 'routes') return preview.columns ?? []
    const cols = [...(preview.columns ?? [])]
    if (!cols.includes('offload_minutes')) cols.push('offload_minutes')
    return cols
  }, [preview])
  const expandedRowData = expandedRow === null ? null : (previewRows[expandedRow] ?? null)

  const expandedJson = useMemo(() => {
    if (!expandedRowData) return ''
    return safeStringify(expandedRowData, 2)
  }, [expandedRowData])

  const openRowJson = (rowIndex: number) => {
    setExpandedRow(rowIndex)
    setJsonModalOpen(true)
  }

  useEffect(() => {
    if (!jsonModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setJsonModalOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [jsonModalOpen])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Database Tables</h2>
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className={`${selectClass} rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ems-red`}
          disabled={loadingTables || tableCount === 0}
        >
          {tableCount === 0 ? (
            <option value="" style={optionStyle}>
              {loadingTables ? 'Loading…' : 'No tables found'}
            </option>
          ) : (
            tables.map((t) => (
              <option key={t.name} value={t.name} style={optionStyle}>
                {t.name}
              </option>
            ))
          )}
        </select>
      </div>

      {loadingTables ? (
        <div className={`rounded-xl border p-4 ${borderClass}`}>
          <p className={tdClass}>Loading tables…</p>
        </div>
      ) : error ? (
        <div className={`rounded-xl border p-4 ${borderClass}`}>
          <p className="text-ems-red text-sm">{error}</p>
          <p className={`text-xs mt-2 ${isDark ? 'text-white/50' : 'text-gray-500'}`}>
            This view uses `GET /admin/db/tables` and `GET /admin/db/tables/:name`. If this fails, verify you’re logged in as an admin and that the DB is reachable.
          </p>
        </div>
      ) : (
        <div className={`rounded-xl border overflow-auto ${borderClass}`}>
          {loadingPreview ? (
            <div className="p-4">
              <p className={tdClass}>Loading `{selected}`…</p>
            </div>
          ) : preview ? (
            <>
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {previewColumns.map((col) => (
                      <th
                        key={col}
                        className={`px-3 py-2 text-left text-xs font-semibold whitespace-nowrap ${thClass}`}
                      >
                        {col}
                      </th>
                    ))}
                    <th className={`px-3 py-2 text-left text-xs font-semibold ${thClass}`}>
                      JSON
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.slice(0, 30).map((row, i) => (
                    <tr
                      key={i}
                      className={`border-t ${borderClass} ${rowHover} cursor-pointer`}
                      onClick={() => openRowJson(i)}
                    >
                      {previewColumns.map((col) => {
                        const val = row[col]
                        const { display, title } = cellDisplayForColumn(col, val, preview?.lookups)
                        return (
                          <td
                            key={col}
                            className={`px-3 py-2 whitespace-nowrap max-w-[200px] truncate ${tdClass}`}
                            title={title}
                          >
                            {display}
                          </td>
                        )
                      })}
                      <td className={`px-3 py-2 ${tdClass}`}>
                        <button
                          type="button"
                          className="text-ems-red text-xs font-medium underline"
                          onClick={(e) => {
                            e.stopPropagation()
                            openRowJson(i)
                          }}
                        >
                          View JSON
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className={`p-3 border-t ${borderClass}`}>
                <p className={`text-xs ${isDark ? 'text-white/50' : 'text-gray-500'}`}>
                  Showing up to {preview.limit} rows from `{preview.name}`
                  {preview.orderBy ? ` · newest first by \`${preview.orderBy}\`` : ''}. ID columns show a friendly label when available; hover for the raw value.
                </p>
              </div>

              {jsonModalOpen && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center px-4"
                  role="dialog"
                  aria-modal="true"
                  onMouseDown={(e) => {
                    // click outside closes
                    if (e.target === e.currentTarget) setJsonModalOpen(false)
                  }}
                >
                  <div className={`absolute inset-0 ${isDark ? 'bg-black/70' : 'bg-black/40'}`} />
                  <div
                    className={`relative w-full max-w-3xl rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden`}
                  >
                    <div className={`p-4 border-b ${isDark ? 'border-white/10' : 'border-gray-200'}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className={`text-xs ${isDark ? 'text-white/60' : 'text-gray-600'}`}>
                            {preview?.name ? `Table: ${preview.name}` : 'Row JSON'}
                          </p>
                          <p className="text-sm font-semibold">
                            {expandedRowData ? `Row ${expandedRow !== null ? expandedRow + 1 : ''}` : 'No row selected'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setJsonModalOpen(false)}
                          className={`px-3 py-2 rounded-xl text-sm font-semibold touch-target ${
                            isDark ? 'bg-white/10 border border-white/15' : 'bg-gray-100 border border-gray-200'
                          }`}
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <div className="p-4 max-h-[70vh] overflow-auto">
                      <pre
                        className={`text-xs whitespace-pre-wrap break-all rounded-lg p-3 ${
                          isDark ? 'bg-black/30 text-white/80' : 'bg-gray-50 text-gray-800'
                        }`}
                      >
                        {expandedRowData ? expandedJson : 'No row selected.'}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-4">
              <p className={tdClass}>No preview data.</p>
            </div>
          )}
        </div>
      )}

      <p className={`text-xs ${isDark ? 'text-white/50' : 'text-gray-500'}`}>
        Admin-only: browse live public tables with a limited row preview.
      </p>
    </div>
  )
}
