import 'leaflet/dist/leaflet.css'
import { Circle, CircleMarker, MapContainer, Polyline, Popup, TileLayer } from 'react-leaflet'

export type ShiftMapHospital = {
  hospital_id: string
  hospital_name: string
  geofence_radius_meters: number | null
  er_wall_time_minutes: number | null
  lat: number | null
  lng: number | null
}

export type ShiftMapRoute = {
  route_id: string
  shift_id: string
  start_lat: number | null
  start_lng: number | null
  navigating_to_hospital_id: string | null
  arrival_hospital_id: string | null
  start_travel_time: string | null
  end_travel_time: string | null
  dropped_off_patient_time: string | null
  offload_minutes: number | null
}

export type ShiftMapTelemetry = {
  telemetry_id: string
  shift_id: string
  lat: number | null
  lng: number | null
  recorded_at: string
}

type Props = {
  hospitals: ShiftMapHospital[]
  routes: ShiftMapRoute[]
  telemetry: ShiftMapTelemetry[]
  isDark: boolean
}

const ROUTE_COLORS = [
  '#3b82f6',
  '#ef4444',
  '#22c55e',
  '#eab308',
  '#a855f7',
  '#06b6d4',
  '#f97316',
  '#84cc16',
]

export function UserShiftMap({ hospitals, routes, telemetry, isDark }: Props) {
  const hospitalById = new Map(hospitals.map((h) => [h.hospital_id, h]))

  const routeColorById = new Map<string, string>()
  routes.forEach((r, idx) => routeColorById.set(r.route_id, ROUTE_COLORS[idx % ROUTE_COLORS.length]!))

  const allPoints: [number, number][] = []
  telemetry.forEach((p) => {
    if (p.lat != null && p.lng != null) allPoints.push([p.lat, p.lng])
  })
  hospitals.forEach((h) => {
    if (h.lat != null && h.lng != null) allPoints.push([h.lat, h.lng])
  })
  routes.forEach((r) => {
    if (r.start_lat != null && r.start_lng != null) allPoints.push([r.start_lat, r.start_lng])
  })

  const center: [number, number] = allPoints[0] ?? [33.7765, -84.3996]

  return (
    <>
      <style>{`
        .leaflet-control-zoom a:not(:last-child) {
          border-bottom: 1px solid ${isDark ? '#2d2d3f' : '#ccc'} !important;
        }
        .leaflet-control-zoom a {
          background-color: ${isDark ? '#1a1a2e' : '#ffffff'} !important;
          color: ${isDark ? '#ffffff' : '#000000'} !important;
        }
        .leaflet-control-zoom a:hover {
          background-color: ${isDark ? '#2d2d3f' : '#f4f4f4'} !important;
        }
        .leaflet-bar {
          border: ${isDark ? '1px solid #2d2d3f' : '2px solid rgba(0,0,0,0.2)'} !important;
        }
        .leaflet-control-attribution {
          background: ${isDark ? 'rgba(26, 26, 46, 0.8)' : 'rgba(255, 255, 255, 0.8)'} !important;
          color: ${isDark ? '#94a3b8' : '#333'} !important;
        }
        .leaflet-control-attribution a {
          color: ${isDark ? '#60a5fa' : '#0078A8'} !important;
        }
      `}</style>
      <MapContainer center={center} zoom={11} className="w-full h-[520px] rounded-xl overflow-hidden" scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url={isDark
          ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
          : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'}
      />

      {hospitals.map((h) => {
        if (h.lat == null || h.lng == null) return null
        const radius = Math.max(50, Number(h.geofence_radius_meters ?? 200))
        return (
          <Circle
            key={`h-circle-${h.hospital_id}`}
            center={[h.lat, h.lng]}
            radius={radius}
            pathOptions={{ color: '#f97316', fillColor: '#f97316', fillOpacity: 0.12, weight: 2 }}
          >
            <Popup>
              <div className="text-sm">
                <p className="font-semibold">{h.hospital_name}</p>
                <p>Geofence: {radius}m</p>
                <p>Wall time: {h.er_wall_time_minutes ?? 0} min</p>
              </div>
            </Popup>
          </Circle>
        )
      })}

      {routes.map((r) => {
        const color = routeColorById.get(r.route_id) ?? '#3b82f6'
        const navHospital = r.navigating_to_hospital_id
          ? hospitalById.get(r.navigating_to_hospital_id)
          : null
        const arrHospital = r.arrival_hospital_id ? hospitalById.get(r.arrival_hospital_id) : null

        const segment: [number, number][] = []
        if (r.start_lat != null && r.start_lng != null) segment.push([r.start_lat, r.start_lng])
        if (navHospital?.lat != null && navHospital?.lng != null) segment.push([navHospital.lat, navHospital.lng])

        return (
          <div key={r.route_id}>
            {segment.length >= 2 && (
              <Polyline positions={segment} pathOptions={{ color, weight: 4, opacity: 0.9 }}>
                <Popup>
                  <div className="text-sm">
                    <p className="font-semibold">Route {r.route_id.slice(0, 8)}</p>
                    <p>Shift: {r.shift_id.slice(0, 8)}</p>
                    <p>Offload: {r.offload_minutes ?? '—'} min</p>
                  </div>
                </Popup>
              </Polyline>
            )}
            {r.start_lat != null && r.start_lng != null && (
              <CircleMarker
                center={[r.start_lat, r.start_lng]}
                radius={7}
                pathOptions={{ color, fillColor: color, fillOpacity: 1 }}
              >
                <Popup>
                  <div className="text-sm">
                    <p className="font-semibold">Route start</p>
                    <p>Route: {r.route_id.slice(0, 8)}</p>
                    <p>{r.start_travel_time ?? '—'}</p>
                  </div>
                </Popup>
              </CircleMarker>
            )}
            {arrHospital?.lat != null && arrHospital?.lng != null && (
              <CircleMarker
                center={[arrHospital.lat, arrHospital.lng]}
                radius={8}
                pathOptions={{ color, fillColor: color, fillOpacity: 1 }}
              >
                <Popup>
                  <div className="text-sm">
                    <p className="font-semibold">Route end</p>
                    <p>{arrHospital.hospital_name}</p>
                    <p>Arrival: {r.end_travel_time ?? '—'}</p>
                    <p>Drop-off: {r.dropped_off_patient_time ?? '—'}</p>
                    <p>Offload: {r.offload_minutes ?? '—'} min</p>
                  </div>
                </Popup>
              </CircleMarker>
            )}
          </div>
        )
      })}

      {telemetry.map((t) => {
        if (t.lat == null || t.lng == null) return null
        const shiftRoutes = routes.filter((r) => r.shift_id === t.shift_id)
        const color = routeColorById.get(shiftRoutes[0]?.route_id ?? '') ?? '#60a5fa'
        return (
          <CircleMarker
            key={t.telemetry_id}
            center={[t.lat, t.lng]}
            radius={3}
            pathOptions={{ color, fillColor: color, fillOpacity: isDark ? 0.8 : 0.7, weight: 1 }}
          >
            <Popup>
              <div className="text-xs">
                <p>Ping: {t.recorded_at}</p>
                <p>Shift: {t.shift_id.slice(0, 8)}</p>
              </div>
            </Popup>
          </CircleMarker>
        )
      })}
    </MapContainer>
    </>
  )
}

