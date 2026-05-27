import * as Location from 'expo-location'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from '@react-navigation/native'
import { CompactSelect, type CompactSelectOption } from '../components/CompactSelect'
import { HospitalMap } from '../components/HospitalMap'
import { OffloadTimesHospitalCard } from '../components/OffloadTimesHospitalCard'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import type { MapHospital } from '../data/mapHospitals'
import { getOffloadStats, getOffloadTimeColor } from '../data/mapHospitals'
import { enrichHospitalRowsWithSpecialties } from '../lib/enrichHospitalRowsWithSpecialties'
import { parseHospitalSpecialties } from '../lib/parseHospitalSpecialties'
import { SPECIALTY_LABELS } from '../data/specialtyLabels'
import type { SpecialtyKey } from '../types'
import { SPECIALTIES } from '../types'
import { ems, getThemeColors } from '../theme/colors'
import { spacing } from '../theme/spacing'

type ViewMode = 'list' | 'map'
type SortMode = 'name-asc' | 'name-desc' | 'offload-asc' | 'offload-desc'
type SpecialtyFilterValue = 'any' | SpecialtyKey
type ApiHospitalRow = {
  hospital_id: string
  hospital_name: string
  address?: string
  phone_number?: string
  lat: number
  lng: number
  geofence_radius_meters?: number | null
  er_wall_time_minutes: number
  en_route_num: number
  at_hospital_num: number
  /** From list json_agg or filled by GET /hospitals/:id/specialties. */
  specialties?: unknown
}

const SORT_OPTIONS: CompactSelectOption[] = [
  { label: 'Offload time ↑', value: 'offload-asc' },
  { label: 'Offload time ↓', value: 'offload-desc' },
  { label: 'Name A–Z', value: 'name-asc' },
  { label: 'Name Z–A', value: 'name-desc' },
]

const SPECIALTY_FILTER_OPTIONS: CompactSelectOption[] = [
  { label: 'Any specialty', value: 'any' },
  ...SPECIALTIES.map((key) => ({
    label: SPECIALTY_LABELS[key],
    value: key,
  })),
]

export function OffloadTimesScreen() {
  const { authFetch } = useAuth()
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const [view, setView] = useState<ViewMode>('list')
  const [sortMode, setSortMode] = useState<SortMode>('offload-asc')
  const [specialtyFilter, setSpecialtyFilter] = useState<SpecialtyFilterValue>('any')
  const [userLocation, setUserLocation] = useState<{ lat: number; long: number } | null>(null)
  const [hospitalsData, setHospitalsData] = useState<MapHospital[]>([])
  const [loadingHospitals, setLoadingHospitals] = useState(true)
  const [refreshingHospitals, setRefreshingHospitals] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [mapReady, setMapReady] = useState(false)
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null)
  const authFetchRef = useRef(authFetch)

  useEffect(() => {
    authFetchRef.current = authFetch
  }, [authFetch])

  const numberColor = theme === 'dark' ? '#fff' : '#111827'

  const fetchHospitals = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      try {
        if (mode === 'refresh') setRefreshingHospitals(true)
        else setLoadingHospitals(true)
        setLoadError('')
        const response = await authFetchRef.current('/hospitals')
        if (!response.ok) {
          const errBody = await response.json().catch(() => null)
          throw new Error(errBody?.error ?? `Request failed (${response.status})`)
        }
        const json = await response.json()
        const rows: ApiHospitalRow[] = Array.isArray(json) ? json : []

        await enrichHospitalRowsWithSpecialties(rows, authFetchRef.current)

        const mapped: MapHospital[] = rows
          .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
          .map((row, idx) => ({
            id: idx + 1,
            hospitalId: row.hospital_id,
            name: row.hospital_name,
            lat: row.lat,
            long: row.lng,
            radiusMeters: row.geofence_radius_meters ?? 200,
            offloadMinutes: row.er_wall_time_minutes ?? 0,
            inboundAmbulances: row.en_route_num ?? 0,
            atHospitalNum: row.at_hospital_num ?? 0,
            phone: row.phone_number?.trim() || undefined,
            specialties: parseHospitalSpecialties(row.specialties),
          }))

        setHospitalsData(mapped)
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load hospitals')
        setHospitalsData([])
      } finally {
        if (mode === 'refresh') setRefreshingHospitals(false)
        else setLoadingHospitals(false)
      }
    },
    [],
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await fetchHospitals('initial')
      if (cancelled) return
    })()
    return () => {
      cancelled = true
    }
  }, [fetchHospitals])

  const refreshUserLocation = useCallback(async () => {
    const { status } = await Location.requestForegroundPermissionsAsync()
    if (status !== 'granted') return
    try {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      })
      setUserLocation({
        lat: pos.coords.latitude,
        long: pos.coords.longitude,
      })
    } catch {
      // location unavailable
    }
  }, [])

  useEffect(() => {
    void refreshUserLocation()
  }, [refreshUserLocation])

  useEffect(() => {
    if (view === 'map') {
      void refreshUserLocation()
    }
  }, [view, refreshUserLocation])

  useFocusEffect(
    useCallback(() => {
      if (view === 'map') {
        void refreshUserLocation()
      }
    }, [view, refreshUserLocation]),
  )

  useEffect(() => {
    if (view !== 'map') setMapReady(false)
  }, [view])

  const parsedSpecialtyFilter = useMemo<SpecialtyKey | null>(() => {
    if (specialtyFilter === 'any') return null
    return specialtyFilter
  }, [specialtyFilter])

  const sortedHospitals = useMemo(() => {
    return hospitalsData.slice().sort((a, b) => {
      switch (sortMode) {
        case 'name-asc':
          return a.name.localeCompare(b.name)
        case 'name-desc':
          return b.name.localeCompare(a.name)
        case 'offload-desc':
          return b.offloadMinutes - a.offloadMinutes
        case 'offload-asc':
        default:
          return a.offloadMinutes - b.offloadMinutes
      }
    })
  }, [sortMode, hospitalsData])

  const filteredSortedHospitals = useMemo(() => {
    if (!parsedSpecialtyFilter) return sortedHospitals
    return sortedHospitals.filter((h) => {
      const rows = h.specialties ?? []
      const present = new Set(rows.map((r) => r.key))
      return present.has(parsedSpecialtyFilter)
    })
  }, [sortedHospitals, parsedSpecialtyFilter])

  const mapSelectedHospital = useMemo(() => {
    if (view !== 'map' || !selectedHospitalId) return null
    return (
      filteredSortedHospitals.find((h) => (h.hospitalId ?? `h-${h.id}`) === selectedHospitalId) ?? null
    )
  }, [view, selectedHospitalId, filteredSortedHospitals])

  const iosOffloadCalloutContentKey = useMemo(() => {
    if (!mapSelectedHospital) return 0
    return `${mapSelectedHospital.offloadMinutes}|${mapSelectedHospital.inboundAmbulances}|${mapSelectedHospital.atHospitalNum ?? 0}`
  }, [mapSelectedHospital])
  const { minOffload, maxOffload } = useMemo(
    () => getOffloadStats(filteredSortedHospitals),
    [filteredSortedHospitals],
  )

  const getColor = useCallback((h: MapHospital) => getOffloadTimeColor(h.offloadMinutes, minOffload, maxOffload), [minOffload, maxOffload])

  const renderIosOffloadCallout = useCallback(
    (h: MapHospital) => {
      const atHosp = h.atHospitalNum ?? Math.max(0, h.inboundAmbulances - 1)
      return (
        <OffloadTimesHospitalCard
          name={h.name}
          lat={h.lat}
          long={h.long}
          offloadMinutes={h.offloadMinutes}
          ambulancesEnRoute={h.inboundAmbulances}
          ambulancesAtHospital={atHosp}
          badgeBorderColor={getOffloadTimeColor(h.offloadMinutes, minOffload, maxOffload)}
          badgeTextColor={numberColor}
          phone={h.phone?.trim() || `+1404555${String(h.id).padStart(4, '0')}`}
          specialties={h.specialties}
          surfaceColor={c.cardBg}
          compactInCallout
        />
      )
    },
    [c.cardBg, maxOffload, minOffload, numberColor],
  )

  const bottomPad = spacing.tabBarHeight + Math.max(insets.bottom, 8) + 16

  const legendAndFilters = (
    <View style={[styles.headerBlock, { paddingHorizontal: 16 }]}>
      <View style={styles.legendRow}>
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={[styles.legendHeading, { color: c.textMuted60 }]}>Specialty status:</Text>
          <View style={styles.legendChips}>
            <View style={[styles.legendChip, { backgroundColor: 'rgba(34,197,94,0.8)' }]}>
              <Text style={[styles.legendChipText, { color: '#fff' }]}>Open</Text>
            </View>
            <View style={[styles.legendChip, { backgroundColor: 'rgba(245,158,11,0.8)' }]}>
              <Text style={[styles.legendChipText, { color: '#000' }]}>Divert</Text>
            </View>
            <View style={[styles.legendChip, { backgroundColor: 'rgba(220,38,38,0.8)' }]}>
              <Text style={[styles.legendChipText, { color: '#fff' }]}>Closed</Text>
            </View>
          </View>
        </View>

        <View style={[styles.segment, { backgroundColor: c.segmentBg }]}>
          <Pressable
            onPress={() => setView('list')}
            style={[
              styles.segmentBtn,
              view === 'list' && { backgroundColor: ems.red },
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                { color: view === 'list' ? '#fff' : c.segmentInactive },
              ]}
            >
              List
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setView('map')}
            style={[
              styles.segmentBtn,
              view === 'map' && { backgroundColor: ems.red },
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                { color: view === 'map' ? '#fff' : c.segmentInactive },
              ]}
            >
              Map
            </Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.pickerRow}>
        {view === 'list' ? (
          <View style={[styles.pickerGroup, styles.pickerGroupHalf]}>
            <Text style={[styles.pickerLabel, { color: c.textMuted60 }]}>Order by</Text>
            <CompactSelect
              value={sortMode}
              options={SORT_OPTIONS}
              onValueChange={(v) => setSortMode(v as SortMode)}
              c={c}
              theme={theme}
            />
          </View>
        ) : null}
        <View style={[styles.pickerGroup, view === 'list' ? styles.pickerGroupHalf : null]}>
          <Text style={[styles.pickerLabel, { color: c.textMuted60 }]}>Specialty</Text>
          <CompactSelect
            value={specialtyFilter}
            options={SPECIALTY_FILTER_OPTIONS}
            onValueChange={(v) => setSpecialtyFilter(v as SpecialtyFilterValue)}
            c={c}
            theme={theme}
          />
        </View>
      </View>
    </View>
  )

  const emptyState = (
    <View style={styles.emptyWrap}>
      {loadingHospitals ? (
        <>
          <ActivityIndicator color={c.textMuted} />
          <Text style={[styles.emptyText, { color: c.textMuted }]}>Loading hospitals...</Text>
        </>
      ) : loadError ? (
        <Text style={[styles.emptyText, { color: ems.red }]}>{loadError}</Text>
      ) : (
        <Text style={[styles.emptyText, { color: c.textMuted }]}>No hospital data available.</Text>
      )}
    </View>
  )

  if (hospitalsData.length === 0 || loadingHospitals) {
    return (
      <View style={[styles.root, { backgroundColor: c.bg }]}>
        <View style={styles.topPad} />
        {emptyState}
      </View>
    )
  }

  if (view === 'map') {
    const selectedHospital = mapSelectedHospital

    return (
      <View style={[styles.root, { backgroundColor: c.bg }]}>
        <View style={styles.topPad} />
        {legendAndFilters}
        <View style={[styles.mapSection, { flex: 1 }]}>
          <View
            onLayout={() => setMapReady(true)}
            style={[
              styles.mapWrap,
              { borderColor: c.cardBorder, backgroundColor: c.cardBg, borderRadius: 0, borderWidth: 0 },
              Platform.OS === 'android' && styles.mapWrapAndroid,
            ]}
          >
            {!mapReady ? (
              <View style={styles.mapLoading}>
                <ActivityIndicator color={c.textMuted} />
                <Text style={[styles.mapLoadingText, { color: c.textMuted }]}>
                  Loading map...
                </Text>
              </View>
            ) : (
              <HospitalMap
                hospitals={filteredSortedHospitals}
                getMarkerColor={getColor}
                userLocation={userLocation}
                theme={theme}
                fullScreen
                renderIosAnchoredCallout={Platform.OS === 'ios' ? renderIosOffloadCallout : undefined}
                anchoredCalloutSurfaceColor={c.cardBg}
                selectedHospitalKey={selectedHospitalId}
                iosCalloutContentKey={iosOffloadCalloutContentKey}
                onHospitalSelect={(h) => setSelectedHospitalId(h.hospitalId ?? `h-${h.id}`)}
                onMapPress={() => setSelectedHospitalId(null)}
              />
            )}
          </View>

          {/* Android: floating card. iOS: map-anchored Callout on the marker (HospitalMap). */}
          {selectedHospital && Platform.OS === 'android' ? (
            <View
              style={{
                position: 'absolute',
                top: 8,
                left: 16,
                right: 16,
                zIndex: 10,
              }}
            >
              <OffloadTimesHospitalCard
                name={selectedHospital.name}
                lat={selectedHospital.lat}
                long={selectedHospital.long}
                offloadMinutes={selectedHospital.offloadMinutes}
                ambulancesEnRoute={selectedHospital.inboundAmbulances}
                ambulancesAtHospital={selectedHospital.atHospitalNum ?? 0}
                badgeBorderColor={getColor(selectedHospital)}
                badgeTextColor={numberColor}
                phone={selectedHospital.phone}
                specialties={selectedHospital.specialties}
              />
            </View>
          ) : null}
        </View>
      </View>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <ScrollView
        style={styles.scrollFlex}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        refreshControl={
          <RefreshControl
            refreshing={refreshingHospitals}
            onRefresh={() => void fetchHospitals('refresh')}
            tintColor={ems.red}
            colors={[ems.red]}
          />
        }
      >
        <View style={styles.topPad} />
        {legendAndFilters}
        <View style={[styles.list, { paddingHorizontal: 16, marginTop: -4 }]}>
          {filteredSortedHospitals.length === 0 ? (
            <Text style={[styles.filterEmptyText, { color: c.textMuted }]}>
              No hospitals match this filter.
            </Text>
          ) : (
            filteredSortedHospitals.map((h) => (
              <OffloadTimesHospitalCard
                key={h.hospitalId ?? `h-${h.id}`}
                name={h.name}
                lat={h.lat}
                long={h.long}
                offloadMinutes={h.offloadMinutes}
                ambulancesEnRoute={h.inboundAmbulances}
                ambulancesAtHospital={h.atHospitalNum ?? 0}
                badgeBorderColor={getColor(h)}
                badgeTextColor={numberColor}
                phone={h.phone}
                specialties={h.specialties}
              />
            ))
          )}
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollFlex: {
    flex: 1,
  },
  topPad: {
    paddingTop: 16,
    paddingBottom: 8,
  },
  scrollContent: {
    paddingTop: 0,
  },
  headerBlock: {
    gap: 10,
    marginBottom: 24,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  legendHeading: {
    fontSize: 11,
    fontWeight: '600',
  },
  legendChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  legendChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  legendChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  filterEmptyText: {
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 24,
  },
  mapSection: {
    flex: 1,
    minHeight: 200,
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  h1: {
    fontSize: 20,
    fontWeight: '700',
    flex: 1,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    minHeight: 40,
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
  },
  pickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  pickerGroup: {
    flex: 1,
    minWidth: 130,
    gap: 2,
  },
  pickerGroupHalf: {
    flex: 1,
    minWidth: 130,
  },
  pickerLabel: {
    fontSize: 10,
    marginBottom: 2,
  },
  list: {
    gap: 0,
    marginTop: 12,
  },
  mapWrap: {
    flex: 1,
    minHeight: 360,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  /** Avoid MapView + borderRadius + overflow:hidden native crashes on some Android devices. */
  mapWrapAndroid: {
    overflow: 'visible',
    borderRadius: 0,
    borderWidth: 0,
  },
  mapLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 360,
  },
  mapLoadingText: {
    fontSize: 14,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
  },
})
