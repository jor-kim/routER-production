import type { ReactNode } from 'react'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { InteractionManager, Platform, StyleSheet, Text, View } from 'react-native'
import MapView, {
  Callout,
  Circle,
  Marker,
  PROVIDER_DEFAULT,
  type Camera,
  type MapMarker,
  type Region,
} from 'react-native-maps'
import type { MapHospital } from '../data/mapHospitals'
import type { ThemeName } from '../theme/colors'

const ANDROID_DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#1d2c4d' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8ec3b9' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1a3646' }] },
  { featureType: 'administrative.country', elementType: 'geometry.stroke', stylers: [{ color: '#4b6878' }] },
  { featureType: 'administrative.land_parcel', elementType: 'labels.text.fill', stylers: [{ color: '#64779e' }] },
  { featureType: 'administrative.province', elementType: 'geometry.stroke', stylers: [{ color: '#4b6878' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry.stroke', stylers: [{ color: '#334e87' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#023e58' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#283d6a' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#6f9ba5' }] },
  { featureType: 'poi', elementType: 'labels.text.stroke', stylers: [{ color: '#1d2c4d' }] },
  { featureType: 'poi.park', elementType: 'geometry.fill', stylers: [{ color: '#023e58' }] },
  { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#3C7680' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#304a7d' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#98a5be' }] },
  { featureType: 'road', elementType: 'labels.text.stroke', stylers: [{ color: '#1d2c4d' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#2c6675' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#255763' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#b0d5ce' }] },
  { featureType: 'road.highway', elementType: 'labels.text.stroke', stylers: [{ color: '#023e58' }] },
  { featureType: 'transit', elementType: 'labels.text.fill', stylers: [{ color: '#98a5be' }] },
  { featureType: 'transit.line', elementType: 'geometry.fill', stylers: [{ color: '#283d6a' }] },
  { featureType: 'transit.station', elementType: 'geometry', stylers: [{ color: '#3a4762' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e1626' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4e6d70' }] },
]

const ANCHOR_BOTTOM_CENTER = { x: 0.5, y: 1 }
const ANCHOR_CENTER = { x: 0.5, y: 0.5 }

/**
 * MapKit shifts wide custom callouts when pins are near the left/right edge; a fixed UI nudge looks
 * correct on one side only. `calloutOffset`: negative x moves the bubble left (see Marker docs).
 */
function iosCalloutOffsetForAnchorX(screenX: number | null, mapWidth: number): { x: number; y: number } {
  const y = -5
  if (screenX == null || mapWidth <= 0) {
    return { x: -4, y }
  }
  const t = Math.max(0, Math.min(1, screenX / mapWidth))
  const x = -14 + t * 12
  return { x, y }
}

interface HospitalMarkerProps {
  hospital: MapHospital
  markerColor: string
  markerBorder: string
  onPress?: () => void
  isIos: boolean
  /** iOS only: MapKit callout content for the selected marker (stays anchored while panning). */
  renderIosAnchoredCallout?: (h: MapHospital) => ReactNode
  anchoredCalloutSurfaceColor?: string
  isSelectedForIosCallout?: boolean
  /** Bumps when anchored callout inner content changes (e.g. routing travel times loaded). iOS only. */
  iosCalloutContentKey?: string | number
  /** iOS MapKit: shifts the callout in pt (see Marker `calloutOffset`). */
  iosCalloutOffset?: { x: number; y: number }
  /** iOS: marker press screen X from `nativeEvent.position` (for edge-aware callout offset). */
  onIosMarkerPressScreenX?: (screenX: number | null) => void
}

const MemoHospitalMarker = memo(
  ({
    hospital,
    markerColor,
    markerBorder,
    onPress,
    isIos,
    renderIosAnchoredCallout,
    anchoredCalloutSurfaceColor = '#0f172a',
    isSelectedForIosCallout = false,
    iosCalloutContentKey = 0,
    iosCalloutOffset,
    onIosMarkerPressScreenX,
  }: HospitalMarkerProps) => {
    const markerRef = useRef<MapMarker | null>(null)
    const calloutWasVisibleRef = useRef(false)

    const showIosCallout = isIos && !!renderIosAnchoredCallout && isSelectedForIosCallout

    useLayoutEffect(() => {
      if (!showIosCallout) {
        calloutWasVisibleRef.current = false
        return
      }
      const justOpened = !calloutWasVisibleRef.current
      calloutWasVisibleRef.current = true
      if (!justOpened) return
      const id = requestAnimationFrame(() => {
        markerRef.current?.showCallout?.()
      })
      return () => cancelAnimationFrame(id)
    }, [showIosCallout, hospital.hospitalId, hospital.id])

    const calloutBody = showIosCallout ? renderIosAnchoredCallout?.(hospital) : null

    return (
      <Marker
        ref={markerRef}
        coordinate={{ latitude: hospital.lat, longitude: hospital.long }}
        tracksViewChanges={true}
        anchor={isIos ? ANCHOR_BOTTOM_CENTER : ANCHOR_CENTER}
        /* Stem from top-center of the dot; bottom anchor keeps the circle on the coordinate. */
        calloutAnchor={isIos ? { x: 0.5, y: 0 } : undefined}
        calloutOffset={isIos && iosCalloutOffset ? iosCalloutOffset : undefined}
        stopPropagation={isIos && !!renderIosAnchoredCallout}
        onPress={(e) => {
          if (isIos && onIosMarkerPressScreenX && renderIosAnchoredCallout) {
            const p = e.nativeEvent?.position as { x?: number } | undefined
            onIosMarkerPressScreenX(p != null && typeof p.x === 'number' ? p.x : null)
          }
          onPress?.()
        }}
      >
        <View
          style={[styles.dot, { backgroundColor: markerColor, borderColor: markerBorder }]}
          collapsable={false}
        >
          <Text style={styles.dotLabel}>{hospital.offloadMinutes}</Text>
        </View>
        {showIosCallout && calloutBody != null ? (
          <Callout tooltip>
            <View style={styles.calloutWrap} collapsable={false}>
              <View style={styles.calloutCardWrap} collapsable={false}>
                {calloutBody}
                <View style={[styles.calloutArrow, { borderTopColor: anchoredCalloutSurfaceColor }]} />
              </View>
            </View>
          </Callout>
        ) : null}
      </Marker>
    )
  },
  (prev, next) => {
    return (
      prev.hospital.id === next.hospital.id &&
      prev.hospital.hospitalId === next.hospital.hospitalId &&
      prev.hospital.offloadMinutes === next.hospital.offloadMinutes &&
      prev.hospital.inboundAmbulances === next.hospital.inboundAmbulances &&
      prev.hospital.atHospitalNum === next.hospital.atHospitalNum &&
      prev.markerColor === next.markerColor &&
      prev.markerBorder === next.markerBorder &&
      prev.isIos === next.isIos &&
      prev.isSelectedForIosCallout === next.isSelectedForIosCallout &&
      prev.renderIosAnchoredCallout === next.renderIosAnchoredCallout &&
      prev.anchoredCalloutSurfaceColor === next.anchoredCalloutSurfaceColor &&
      prev.iosCalloutContentKey === next.iosCalloutContentKey &&
      prev.iosCalloutOffset?.x === next.iosCalloutOffset?.x &&
      prev.iosCalloutOffset?.y === next.iosCalloutOffset?.y &&
      prev.onIosMarkerPressScreenX === next.onIosMarkerPressScreenX
    )
  },
)

interface YouMarkerProps {
  userLocation: { lat: number; long: number }
  isDark: boolean
}

const MemoYouMarker = memo(({ userLocation, isDark }: YouMarkerProps) => {
  return (
    <Marker
      coordinate={{ latitude: userLocation.lat, longitude: userLocation.long }}
      tracksViewChanges={true}
      anchor={ANCHOR_CENTER}
      tappable={false}
    >
      <View
        style={[styles.youDot, { borderColor: isDark ? 'rgba(15,23,42,0.95)' : '#fff' }]}
        pointerEvents="none"
      >
        <Text style={styles.youLabel}>You</Text>
      </View>
    </Marker>
  )
})

export interface HospitalMapProps {
  hospitals: MapHospital[]
  getMarkerColor?: (hospital: MapHospital) => string
  userLocation?: { lat: number; long: number } | null
  theme?: ThemeName
  onHospitalSelect?: (hospital: MapHospital) => void
  onMapReady?: () => void
  onMapPress?: () => void
  fullScreen?: boolean
  /**
   * iOS only: build the view shown inside the map-anchored callout for the selected marker.
   * Use with `selectedHospitalKey` (`hospitalId ?? \`h-${id}\`` on Offload Times; UUID on routing map).
   */
  renderIosAnchoredCallout?: (hospital: MapHospital) => ReactNode
  /** Callout arrow fill; should match the card background. */
  anchoredCalloutSurfaceColor?: string
  /** Selected hospital key for which the callout is shown. */
  selectedHospitalKey?: string | null
  /**
   * iOS: bump when the selected marker’s callout body updates (e.g. async travel times) so only
   * that pin re-renders; pair with a stable `renderIosAnchoredCallout` (see ref wrapper in map).
   */
  iosCalloutContentKey?: string | number
  /**
   * iOS only: added to the edge-aware `calloutOffset` (e.g. lift a taller routing card so it stays above the pin).
   */
  iosAnchoredCalloutOffsetExtra?: { x: number; y: number }
  /**
   * iOS only: when set, `calloutOffset` uses this fixed base instead of tap-position edge-aware math
   * (stable layout for tall/async callouts like Search by map).
   */
  iosCalloutOffsetFixed?: { x: number; y: number }
}

export function HospitalMap({
  hospitals,
  getMarkerColor,
  userLocation,
  theme = 'dark',
  onHospitalSelect,
  onMapReady,
  onMapPress,
  fullScreen = false,
  renderIosAnchoredCallout,
  anchoredCalloutSurfaceColor,
  selectedHospitalKey = null,
  iosCalloutContentKey = 0,
  iosAnchoredCalloutOffsetExtra,
  iosCalloutOffsetFixed,
}: HospitalMapProps) {
  const mapRef = useRef<MapView | null>(null)
  const renderCalloutRef = useRef(renderIosAnchoredCallout)
  renderCalloutRef.current = renderIosAnchoredCallout
  const stableRenderIosCallout = useCallback((h: MapHospital) => {
    const fn = renderCalloutRef.current
    return fn ? fn(h) : null
  }, [])
  const lastRegionRef = useRef<Region | null>(null)
  /** iOS: MapKit often pans when a marker is selected / callout opens; we snap the camera back. */
  const iosRegionRestoreTokenRef = useRef(0)
  const pendingCameraRestoreRef = useRef<Camera | null>(null)
  const suppressMapDeselectUntilRef = useRef(0)
  const previousThemeRef = useRef(theme)
  const [selectedMarkerKey, setSelectedMarkerKey] = useState<string | null>(null)
  const [androidMapTheme, setAndroidMapTheme] = useState(theme)
  const [androidMapKeyVersion, setAndroidMapKeyVersion] = useState(0)
  /** iOS: avoid mounting all MapKit overlays in the first frame (watchdog / main-thread stalls). */
  const [iosOverlaysAllowed, setIosOverlaysAllowed] = useState(false)
  const [iosCalloutAnchorScreenX, setIosCalloutAnchorScreenX] = useState<number | null>(null)
  /** Width must not live in React state: callout close relayouts the map and `setState` re-renders every pin (teleport). */
  const iosMapWidthRef = useRef(0)
  const iosMapReadyDidStaggerRef = useRef(false)

  const validHospitals = useMemo(
    () =>
      hospitals.filter(
        (h) =>
          Number.isFinite(h.lat) &&
          Number.isFinite(h.long) &&
          Math.abs(h.lat) <= 90 &&
          Math.abs(h.long) <= 180,
      ),
    [hospitals],
  )

  const centerLat = userLocation?.lat ?? 33.7765
  const centerLong = userLocation?.long ?? -84.3996
  const delta = userLocation ? 0.15 : 0.35
  const isDark = theme === 'dark'
  const mapViewKey = Platform.OS === 'android' ? `android-${androidMapKeyVersion}-${androidMapTheme}` : 'ios-map'

  const mapLayoutStyle = useMemo(
    () => [
      styles.map,
      fullScreen && { borderRadius: 0 },
      Platform.OS === 'ios' && fullScreen ? { overflow: 'visible' as const } : null,
    ],
    [fullScreen],
  )

  useEffect(() => {
    const liveKeys = new Set(validHospitals.map((h) => h.hospitalId ?? `m-${h.id}`))
    if (selectedMarkerKey && !liveKeys.has(selectedMarkerKey)) {
      setSelectedMarkerKey(null)
    }
  }, [validHospitals, selectedMarkerKey])

  useEffect(() => {
    if (Platform.OS !== 'ios') return
    if (!selectedHospitalKey) setIosCalloutAnchorScreenX(null)
  }, [selectedHospitalKey])

  const onIosHospitalMarkerPressScreenX = useCallback((screenX: number | null) => {
    setIosCalloutAnchorScreenX(screenX)
  }, [])

  const iosCalloutOffsetComputed = useMemo(() => {
    const base =
      iosCalloutOffsetFixed != null
        ? iosCalloutOffsetFixed
        : iosCalloutOffsetForAnchorX(iosCalloutAnchorScreenX, iosMapWidthRef.current)
    const ex = iosAnchoredCalloutOffsetExtra
    if (!ex) return base
    return { x: base.x + ex.x, y: base.y + ex.y }
  }, [
    iosAnchoredCalloutOffsetExtra,
    iosCalloutOffsetFixed,
    iosCalloutAnchorScreenX,
  ])

  const preserveIosRegionAfterHospitalMarkerPress = useCallback(() => {
    const region = lastRegionRef.current
    if (!region || !mapRef.current) return
    const snap: Region = { ...region }
    const token = (iosRegionRestoreTokenRef.current += 1)
    const restore = () => {
      if (iosRegionRestoreTokenRef.current !== token) return
      mapRef.current?.animateToRegion(snap, 0)
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(restore)
    })
    setTimeout(restore, 100)
    setTimeout(restore, 280)
  }, [])

  const handleIosMapReady = useCallback(() => {
    onMapReady?.()
    /* MapKit can fire onMapReady again (e.g. after deselecting a callout); re-running the stagger wipes all pins. */
    if (iosMapReadyDidStaggerRef.current) return
    iosMapReadyDidStaggerRef.current = true
    setIosOverlaysAllowed(false)
    InteractionManager.runAfterInteractions(() => {
      setTimeout(() => setIosOverlaysAllowed(true), 150)
    })
  }, [onMapReady])

  useEffect(() => {
    if (Platform.OS !== 'android') {
      previousThemeRef.current = theme
      return
    }
    if (previousThemeRef.current === theme) return
    const themeToApply = theme
    previousThemeRef.current = theme

    let cancelled = false
    const remountWithTheme = async () => {
      try {
        const camera = await mapRef.current?.getCamera?.()
        if (!cancelled && camera) {
          pendingCameraRestoreRef.current = camera
        }
      } catch {
        // Fallback
      } finally {
        if (!cancelled) {
          setAndroidMapTheme(themeToApply)
          setAndroidMapKeyVersion((v) => v + 1)
        }
      }
    }

    void remountWithTheme()
    return () => {
      cancelled = true
    }
  }, [theme])

  if (validHospitals.length === 0) {
    return <View style={[styles.mapContainer, { flex: fullScreen ? 1 : undefined }]} />
  }

  const userLocValid =
    userLocation &&
    Number.isFinite(userLocation.lat) &&
    Number.isFinite(userLocation.long) &&
    Math.abs(userLocation.lat) <= 90 &&
    Math.abs(userLocation.long) <= 180

  if (Platform.OS === 'ios') {
    const iosHospitalsSlice = iosOverlaysAllowed ? validHospitals : []
    const iosUserExtrasReady = iosOverlaysAllowed && !!userLocValid
    const cardSurface = anchoredCalloutSurfaceColor ?? (isDark ? '#0f172a' : '#ffffff')

    return (
      <MapView
        ref={(ref) => {
          mapRef.current = ref
        }}
        style={mapLayoutStyle}
        provider={PROVIDER_DEFAULT}
        moveOnMarkerPress={false}
        loadingEnabled={false}
        userInterfaceStyle={isDark ? 'dark' : 'light'}
        onLayout={(e) => {
          iosMapWidthRef.current = e.nativeEvent.layout.width
        }}
        initialRegion={
          lastRegionRef.current ?? {
            latitude: centerLat,
            longitude: centerLong,
            latitudeDelta: delta,
            longitudeDelta: delta * 0.8,
          }
        }
        onRegionChangeComplete={(region) => {
          lastRegionRef.current = region
        }}
        onMapReady={handleIosMapReady}
        onPress={() => {
          if (Date.now() < suppressMapDeselectUntilRef.current) return
          setIosCalloutAnchorScreenX(null)
          setSelectedMarkerKey(null)
          onMapPress?.()
        }}
        scrollEnabled
        zoomEnabled
        rotateEnabled={false}
      >
        {iosHospitalsSlice.map((h) => {
          const markerColor = getMarkerColor?.(h) ?? '#f97373'
          const markerBorder = isDark ? 'rgba(15,23,42,0.95)' : '#fff'
          const rowKey = h.hospitalId ?? `h-${h.id}`
          const isSel = !!renderIosAnchoredCallout && selectedHospitalKey === rowKey

          return (
            <MemoHospitalMarker
              key={rowKey}
              hospital={h}
              isIos={true}
              markerColor={markerColor}
              markerBorder={markerBorder}
              renderIosAnchoredCallout={renderIosAnchoredCallout ? stableRenderIosCallout : undefined}
              anchoredCalloutSurfaceColor={cardSurface}
              isSelectedForIosCallout={isSel}
              iosCalloutContentKey={isSel ? iosCalloutContentKey : 0}
              iosCalloutOffset={isSel ? iosCalloutOffsetComputed : undefined}
              onIosMarkerPressScreenX={
                renderIosAnchoredCallout !== undefined && iosCalloutOffsetFixed == null
                  ? onIosHospitalMarkerPressScreenX
                  : undefined
              }
              onPress={() => {
                suppressMapDeselectUntilRef.current = Date.now() + 450
                preserveIosRegionAfterHospitalMarkerPress()
                onHospitalSelect?.(h)
              }}
            />
          )
        })}

        {iosUserExtrasReady && userLocValid ? (
          <>
            <Circle
              center={{ latitude: userLocation.lat, longitude: userLocation.long }}
              radius={80}
              strokeColor="rgba(59,130,246,0.5)"
              fillColor="rgba(59,130,246,0.15)"
            />
            <MemoYouMarker userLocation={userLocation} isDark={isDark} />
          </>
        ) : null}
      </MapView>
    )
  }

  return (
    <View style={styles.mapContainer}>
      <View style={styles.mapSurface}>
        <MapView
          key={mapViewKey}
          ref={(ref) => {
            mapRef.current = ref
          }}
          style={mapLayoutStyle}
          provider={PROVIDER_DEFAULT}
          customMapStyle={androidMapTheme === 'dark' ? ANDROID_DARK_MAP_STYLE : undefined}
          moveOnMarkerPress={false}
          loadingEnabled={false}
          onPress={() => {
            setSelectedMarkerKey(null)
            onMapPress?.()
          }}
          initialRegion={
            lastRegionRef.current ?? {
              latitude: centerLat,
              longitude: centerLong,
              latitudeDelta: delta,
              longitudeDelta: delta * 0.8,
            }
          }
          onRegionChangeComplete={(region) => {
            lastRegionRef.current = region
          }}
          onMapReady={() => {
            onMapReady?.()
            if (pendingCameraRestoreRef.current) {
              mapRef.current?.setCamera(pendingCameraRestoreRef.current)
              pendingCameraRestoreRef.current = null
              return
            }
            if (lastRegionRef.current) {
              mapRef.current?.animateToRegion(lastRegionRef.current, 0)
            }
          }}
          scrollEnabled
          zoomEnabled
          rotateEnabled={false}
        >
          {validHospitals.map((h) => {
            const markerColor = getMarkerColor?.(h) ?? '#f97373'
            const markerBorder = isDark ? 'rgba(15,23,42,0.95)' : '#fff'
            const rowKey = h.hospitalId ?? `m-${h.id}`

            return (
              <MemoHospitalMarker
                key={rowKey}
                hospital={h}
                isIos={false}
                markerColor={markerColor}
                markerBorder={markerBorder}
                onPress={() => {
                  suppressMapDeselectUntilRef.current = Date.now() + 350
                  setSelectedMarkerKey(rowKey)
                  onHospitalSelect?.(h)
                }}
              />
            )
          })}

          {userLocValid ? (
            <>
              <Circle
                center={{ latitude: userLocation.lat, longitude: userLocation.long }}
                radius={80}
                strokeColor="rgba(59,130,246,0.5)"
                fillColor="rgba(59,130,246,0.15)"
              />
              <MemoYouMarker userLocation={userLocation} isDark={isDark} />
            </>
          ) : null}
        </MapView>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  mapContainer: {
    flex: 1,
    width: '100%',
  },
  mapSurface: {
    flex: 1,
    width: '100%',
  },
  map: {
    flex: 1,
    width: '100%',
    ...Platform.select({
      ios: {
        borderRadius: 12,
        overflow: 'hidden',
      },
    }),
  },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  dotLabel: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  youDot: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#fff',
  },
  youLabel: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  /* Width0 + centered row: MapKit anchors the callout to a line through the marker; a full-width
   * wrapper makes the bubble measure ~320pt wide and shifts it sideways (card starts at pin center). */
  calloutWrap: {
    width: 0,
    alignItems: 'center',
    paddingBottom: 0,
  },
  /* Nudge bubble + arrow (iOS anchored callout only; Android never uses this subtree). */
  calloutCardWrap: {
    width: 320,
    maxWidth: 320,
    overflow: 'visible',
  },
  calloutArrow: {
    position: 'absolute',
    left: '50%',
    bottom: -20,
    marginLeft: -12,
    width: 0,
    height: 0,
    borderLeftWidth: 12,
    borderRightWidth: 12,
    borderTopWidth: 20,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
})
