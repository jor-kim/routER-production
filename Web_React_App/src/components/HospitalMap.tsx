import 'leaflet/dist/leaflet.css'
import { MapContainer, TileLayer, CircleMarker, Popup, Tooltip } from 'react-leaflet'
import { SPECIALTIES, SPECIALTY_LABELS } from '../types'
import { WaitTimesHospitalCard } from './WaitTimesHospitalCard'
import { useTheme } from '../context/ThemeContext'
import { ScrollZoomHandler } from './ScrollZoomHandler'

type MapHospital = {
  id: string
  name: string
  lat: number
  long: number
  radiusMeters: number
  waitMinutes: number
  inboundAmbulances: number
  specialties?: {
    specialty_key: string
    specialty_level: string
    diversion_status: 'open' | 'divert' | 'closed'
  }[]
}

export interface Props {
  hospitals: MapHospital[]
  getMarkerColor?: (waitMinutes: number) => string
  userLocation?: { lat: number; long: number } | null
  hoveredHospitalId?: string | null
}

export function HospitalMap({ hospitals, getMarkerColor, userLocation, hoveredHospitalId }: Props) {
  const { theme } = useTheme()
  const numberColor = theme === 'dark' ? '#fff' : '#111827'

  if (hospitals.length === 0) return null

  // Center on user if available, otherwise rough Georgia Tech area
  const centerLat = userLocation?.lat ?? 33.7765
  const centerLong = userLocation?.long ?? -84.3996
  const zoom = userLocation ? 12 : 11

  return (
    <>
      <style>{`
        .leaflet-popup-content-wrapper {
          background: transparent !important;
          box-shadow: none !important;
          padding: 0 !important;
        }
        .leaflet-popup-content {
          margin: 0 !important;
          width: 320px !important;
        }
        .leaflet-popup-content p,
        .leaflet-popup-content div {
          margin: 0 !important;
        }
        .leaflet-popup-tip {
          background: ${theme === 'dark' ? '#1a1a2e' : '#ffffff'} !important;
        }
        .leaflet-popup-close-button {
          color: ${theme === 'dark' ? 'white' : 'black'} !important;
          padding: 8px !important;
          z-index: 10;
          font-size: 16px !important;
        }
        .leaflet-control-zoom a:not(:last-child) {
          border-bottom: 1px solid ${theme === 'dark' ? '#2d2d3f' : '#ccc'} !important;
        }
        .leaflet-control-zoom a {
          background-color: ${theme === 'dark' ? '#1a1a2e' : '#ffffff'} !important;
          color: ${theme === 'dark' ? '#ffffff' : '#000000'} !important;
        }
        .leaflet-control-zoom a:hover {
          background-color: ${theme === 'dark' ? '#2d2d3f' : '#f4f4f4'} !important;
        }
        .leaflet-bar {
          border: ${theme === 'dark' ? '1px solid #2d2d3f' : '2px solid rgba(0,0,0,0.2)'} !important;
        }
        .leaflet-control-attribution {
          background: ${theme === 'dark' ? 'rgba(26, 26, 46, 0.8)' : 'rgba(255, 255, 255, 0.8)'} !important;
          color: ${theme === 'dark' ? '#94a3b8' : '#333'} !important;
        }
        .leaflet-control-attribution a {
          color: ${theme === 'dark' ? '#60a5fa' : '#0078A8'} !important;
        }
      `}</style>
      <MapContainer
        center={[centerLat, centerLong]}
        zoom={zoom}
        className="w-full h-full rounded-2xl overflow-hidden"
        scrollWheelZoom={false}
      >
        <ScrollZoomHandler />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url={theme === 'dark'
            ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
            : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'}
        />
        {hospitals.map((h) => {
          const markerColor = getMarkerColor?.(h.waitMinutes) ?? '#f97373'
          const rows = h.specialties ?? []
          const present = new Set(rows.map((r) => r.specialty_key))
          const specialtyKeys = SPECIALTIES.filter((k) => present.has(k))
          const isHovered = hoveredHospitalId === h.id
          const borderColor = theme === 'dark' ? '#fff' : '#000'

          return (
            <CircleMarker
              key={h.id}
              center={[h.lat, h.long]}
              radius={isHovered ? 14 : 8}
              pathOptions={{
                color: isHovered ? borderColor : markerColor,
                fillColor: markerColor,
                fillOpacity: isHovered ? 1 : 0.8,
                weight: isHovered ? 3 : 1,
              }}
            >
              <Tooltip
                direction="top"
                offset={[0, -10]}
                opacity={1}
                permanent
                className="!bg-black/80 !text-white !border !border-white/20 !rounded-full !px-2 !py-0.5 !text-[11px]"
              >
                {h.waitMinutes} min
              </Tooltip>
              <Popup>
                <div className="premium-popup">
                  <WaitTimesHospitalCard
                    name={h.name}
                    waitMinutes={h.waitMinutes}
                    ambulancesEnRoute={h.inboundAmbulances}
                    ambulancesAtHospital={Math.max(0, h.inboundAmbulances - 1)}
                    badgeBorderColor={markerColor}
                    badgeTextColor={numberColor}
                    className="shadow-2xl pr-8"
                    footerSlot={
                      <div className="flex flex-wrap gap-1 mt-1">
                        {specialtyKeys.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-white/70">
                            No specialty data
                          </span>
                        ) : (
                          specialtyKeys.map((key) => {
                            const row = rows.find((r) => r.specialty_key === key)
                            const status = row?.diversion_status ?? 'open'
                            const cls =
                              status === 'open'
                                ? 'bg-green-500/80 text-white'
                                : status === 'divert'
                                  ? 'bg-amber-500/80 text-black'
                                  : 'bg-red-600/80 text-white'
                            const levelLabel = row?.specialty_level
                              ? `${SPECIALTY_LABELS[key as keyof typeof SPECIALTY_LABELS]} ${row.specialty_level}`
                              : SPECIALTY_LABELS[key as keyof typeof SPECIALTY_LABELS]
                            return (
                              <span
                                key={key}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${cls}`}
                              >
                                {levelLabel}
                              </span>
                            )
                          })
                        )}
                      </div>
                    }
                  />
                </div>
              </Popup>
            </CircleMarker>
          )
        })}
        {userLocation && (
          <CircleMarker
            center={[userLocation.lat, userLocation.long]}
            radius={10}
            pathOptions={{ color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.9 }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={1} permanent>
              You
            </Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
    </>
  )
}
