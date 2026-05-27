import type { ReactNode } from 'react'
import { useCallback, useMemo } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import MapView, { Callout, Circle, Marker, PROVIDER_DEFAULT, PROVIDER_GOOGLE } from 'react-native-maps'
import { OffloadTimesHospitalCard } from './OffloadTimesHospitalCard'
import type { MapHospital } from '../data/mapHospitals'
import { SPECIALTY_LABELS, orderedSpecialtyKeysPresent } from '../data/specialtyLabels'
import type { SpecialtyKey } from '../types'
import type { ThemeName } from '../theme/colors'
import { getThemeColors } from '../theme/colors'

function formatSpecialtyLine(specs: MapHospital['specialties']): string | null {
  const keys = orderedSpecialtyKeysPresent(specs)
  if (keys.length === 0) return null
  const byKey = new Map((specs ?? []).map((s) => [s.key, s]))
  return keys
    .map((key: SpecialtyKey) => {
      const s = byKey.get(key)
      const base = SPECIALTY_LABELS[key]
      const tier = s?.level?.trim() ? ` ${s.level}` : ''
      const div =
        s?.diversionStatus && s.diversionStatus.toLowerCase() !== 'open' ? ` (${s.diversionStatus})` : ''
      return `${base}${tier}${div}`
    })
    .join(' ┬╖ ')
}

function AndroidCalloutBody({
  hospital: h,
  atHospital,
  c,
}: {
  hospital: MapHospital
  atHospital: number
  c: ReturnType<typeof getThemeColors>
}) {
  const specLine = formatSpecialtyLine(h.specialties)
  return (
    <View style={styles.androidCalloutInner} collapsable={false}>
      <Text style={[styles.androidCalloutTitle, { color: c.text }]} numberOfLines={3}>
        {h.name}
      </Text>
      <Text style={[styles.androidCalloutMeta, { color: c.textMuted }]}>
        {h.offloadMinutes} min offload ┬╖ {h.inboundAmbulances} en route ┬╖ {atHospital} at hospital
      </Text>
      {specLine ? (
        <Text style={[styles.androidCalloutSpecs, { color: c.textMuted60 }]} numberOfLines={8}>
            {specLine}
        </Text>
      ) : null}
    </View>
  )
}

export interface HospitalMapProps {
  hospitals: MapHospital[]
  getMarkerColor?: (offloadMinutes: number) => string
  userLocation?: { lat: number; long: number } | null
  theme?: ThemeName
  badgeTextColor?: string
  footerSlotForHospital?: (hospital: MapHospital) => ReactNode
}

export function HospitalMap({
  hospitals,
  getMarkerColor,
  userLocation,
  theme = 'dark',
  badgeTextColor = '#fff',
  footerSlotForHospital,
}: HospitalMapProps) {
  const c = getThemeColors(theme)

  const phoneForHospital = useCallback((id: number) => {
    return `+1404555${String(id).padStart(4, '0')}`
  }, [])

  const centerLat = userLocation?.lat ?? 33.7765
  const centerLong = userLocation?.long ?? -84.3996
  const delta = userLocation ? 0.15 : 0.35

  const isDark = theme === 'dark'
  const calloutSurface = isDark ? '#0f172a' : '#ffffff'

  const mapProvider = useMemo(
    () => (Platform.OS === 'android' ? PROVIDER_DEFAULT : PROVIDER_DEFAULT),
    [],
  )

  if (hospitals.length === 0) return null

  return (
    <MapView
      style={styles.map}
      provider={mapProvider}
      moveOnMarkerPress={false}
      loadingEnabled={false}
      {...(Platform.OS === 'ios'
        ? { userInterfaceStyle: isDark ? ('dark' as const) : ('light' as const) }
        : {})}
      initialRegion={{
        latitude: centerLat,
        longitude: centerLong,
        latitudeDelta: delta,
        longitudeDelta: delta * 0.8,
      }}
      scrollEnabled
      zoomEnabled
      rotateEnabled={false}
    >
      {hospitals.map((h) => {
        const markerColor = getMarkerColor?.(h.offloadMinutes) ?? '#f97373'
        const markerBorder = isDark ? 'rgba(15,23,42,0.95)' : '#fff'
        const rowKey = h.hospitalId ?? `m-${h.id}`
        const calloutPhone = h.phone?.trim() || phoneForHospital(h.id)
        const atHosp = h.atHospitalNum ?? Math.max(0, h.inboundAmbulances - 1)

        return (
          <Marker
            key={rowKey}
            coordinate={{ latitude: h.lat, longitude: h.long }}
            tracksViewChanges={true}
            anchor={{ x: 0.5, y: 1 }}
            calloutAnchor={Platform.OS === 'ios' ? { x: 0.5, y: 1 } : undefined}
          >
            <View
              style={[styles.dot, { backgroundColor: markerColor, borderColor: markerBorder }]}
              collapsable={false}
            >
              <Text style={styles.dotLabel}>{h.offloadMinutes}</Text>
            </View>
            {Platform.OS === 'android' ? (
              <Callout>
                <View
                  style={[styles.androidCalloutShell, { backgroundColor: c.cardBg, borderColor: c.cardBorder }]}
                  collapsable={false}
                >
                  <AndroidCalloutBody hospital={h} atHospital={atHosp} c={c} />
                </View>
              </Callout>
            ) : (
              <Callout tooltip>
                <View style={styles.calloutWrap}>
                  <View style={styles.calloutCardWrap}>
                    <OffloadTimesHospitalCard
                      name={h.name}
                      lat={h.lat}
                      long={h.long}
                      offloadMinutes={h.offloadMinutes}
                      ambulancesEnRoute={h.inboundAmbulances}
                      ambulancesAtHospital={atHosp}
                      badgeBorderColor={markerColor}
                      badgeTextColor={badgeTextColor}
                      phone={calloutPhone}
                      specialties={h.specialties}
                      footerSlot={footerSlotForHospital?.(h)}
                      surfaceColor={calloutSurface}
                      compactInCallout
                    />
                    <View style={[styles.calloutArrow, { borderTopColor: calloutSurface }]} />
                  </View>
                </View>
              </Callout>
            )}
          </Marker>
        )
      })}
      {userLocation && (
        <>
          <Circle
            center={{ latitude: userLocation.lat, longitude: userLocation.long }}
            radius={80}
            strokeColor="rgba(59,130,246,0.5)"
            fillColor="rgba(59,130,246,0.15)"
          />
          <Marker
            coordinate={{ latitude: userLocation.lat, longitude: userLocation.long }}
            tracksViewChanges={false}
          >
            <View style={[styles.youDot, { borderColor: isDark ? 'rgba(15,23,42,0.95)' : '#fff' }]}>
              <Text style={styles.youLabel}>You</Text>
            </View>
          </Marker>
        </>
      )}
    </MapView>
  )
}

const styles = StyleSheet.create({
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
    minWidth: 28,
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
  /** Android: plain callout ΓÇö custom views with Pressable/icons inside Callout often crash. */
  androidCalloutShell: {
    maxWidth: 300,
    borderRadius: 0,
    borderWidth: 0,
    overflow: 'visible',
  },
  androidCalloutInner: {
    padding: 12,
  },
  androidCalloutTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  androidCalloutMeta: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 18,
  },
  androidCalloutSpecs: {
    marginTop: 8,
    fontSize: 11,
    lineHeight: 16,
  },
  calloutWrap: {
    alignItems: 'center',
    paddingBottom: 0,
  },
  calloutCardWrap: {
    width: 320,
    maxWidth: 320,
    position: 'absolute',
    overflow: 'visible',
    bottom: 6,
    marginLeft: 37,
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
