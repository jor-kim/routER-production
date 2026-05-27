import type { ReactNode } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from '@react-navigation/native'
import * as Location from 'expo-location'
import { CompactSelect, type CompactSelectOption } from '../components/CompactSelect'
import { HospitalMap } from '../components/HospitalMap'
import { HospitalOffloadCard } from '../components/HospitalOffloadCard'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { getOffloadTimeColor, type MapHospital } from '../data/mapHospitals'
import { ROUTING_BUTTON_OPTIONS, ROUTING_SPECIALTY_LEVEL_OPTIONS } from '../data/routingOptions'
import { enrichHospitalRowsWithSpecialties } from '../lib/enrichHospitalRowsWithSpecialties'
import { saveHospitalSnapshot, loadHospitalSnapshot } from '../lib/hospitalSnapshot'
import { parseHospitalSpecialties } from '../lib/parseHospitalSpecialties'
import { SPECIALTY_LABELS } from '../data/specialtyLabels'
import { SPECIALTIES } from '../types'
import {
  clearAllShiftRelatedStorage,
  clearPendingDropoff,
  loadLocationMeta,
  loadRoutingState,
  saveRoutingState,
  subscribeRoutingPersistence,
} from '../lib/routingPersistence'
import { prepareDropoffPayload, sendDropoffPut, tryFlushPendingDropoff } from '../lib/routeDropoffSubmit'
import {
  clearSuggestionsSnapshot,
  loadSuggestionsSnapshot,
  saveSuggestionsSnapshot,
} from '../lib/suggestionSnapshot'
import {
  runForcedGeofenceCheckFromPullRefresh,
} from '../lib/shiftGeofenceArrival'
import {
  startShiftLocationTracking,
  stopShiftLocationTracking,
} from '../lib/shiftLocationService'
import { syncNavigatingHospitalGeofence } from '../lib/shiftOsGeofence'
import {
  cancelAllScheduledNotifications,
  dismissAllPresentedNotifications,
  dismissDropOffPromptNotifications,
  notifyBackgroundLocationReminder,
  notifyForegroundOnlyLocationMode,
  notifyShiftTrackingEnded,
  notifyShiftTrackingStarted,
} from '../lib/shiftNotifications'
import {
  clearShiftSession,
  loadShiftSession,
  saveShiftSession,
} from '../lib/shiftSession'
import { ems, getThemeColors } from '../theme/colors'
import { spacing } from '../theme/spacing'
import { SHIFT_LOCATION_TASK } from '../tasks/taskNames'
import { dlog } from '../lib/debugLog'
import type { Hospital, RoutingButtonOption, RoutingView, SpecialtyKey } from '../types'

type SpecialtyFilterValue = 'any' | SpecialtyKey

const SPECIALTY_FILTER_OPTIONS: CompactSelectOption[] = [
  { label: 'Any specialty', value: 'any' },
  ...SPECIALTIES.map((key) => ({
    label: SPECIALTY_LABELS[key],
    value: key,
  })),
]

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
  specialties?: unknown
}

type ApiSuggestionRow = {
  hospital_id: string
  suggestion_rank: number
  estimated_travel_minutes: number
  hospital_wall_time_minutes: number
  total_score?: number
}

const ROUTE_ORIGIN_MAX_AGE_MS = 2 * 60 * 1000

function findRoutingButtonOptionById(id: string): RoutingButtonOption | null {
  const all = [...ROUTING_BUTTON_OPTIONS.generic, ...ROUTING_BUTTON_OPTIONS.specialty]
  return all.find((o) => o.id === id) ?? null
}

function extractApiErrorString(errBody: unknown): string {
  if (!errBody || typeof errBody !== 'object') return ''
  const o = errBody as Record<string, unknown>
  const v = o.error ?? o.message
  return typeof v === 'string' ? v : ''
}

function isEndedShiftApiErrorMessage(text: string): boolean {
  return /ended shift/i.test(text)
}

function apiRowToHospital(row: ApiHospitalRow): Hospital {
  return {
    id: row.hospital_id,
    name: row.hospital_name,
    offloadMinutes: row.er_wall_time_minutes ?? 0,
    lat: row.lat,
    long: row.lng,
    address: row.address ?? '',
    phone: row.phone_number,
    geofenceRadiusMeters: row.geofence_radius_meters ?? 200,
    enRouteNum: row.en_route_num ?? 0,
    atHospitalNum: row.at_hospital_num ?? 0,
    specialties: parseHospitalSpecialties(row.specialties),
  }
}

function diversionBadgeFromStatus(status: string): { label: string; bg: string; fg: string } {
  const s = status.toLowerCase()
  if (s === 'closed') return { label: 'Closed', bg: 'rgba(220,38,38,0.8)', fg: '#fff' }
  if (s === 'divert') return { label: 'Divert', bg: 'rgba(245,158,11,0.8)', fg: '#000' }
  return { label: 'Open', bg: 'rgba(34,197,94,0.8)', fg: '#fff' }
}

function diversionForHospitalAndSpecialty(
  h: Hospital,
  specialtyKey: SpecialtyKey | undefined,
): { label: string; bg: string; fg: string } {
  if (!specialtyKey) return diversionBadgeFromStatus('open')
  const row = h.specialties?.find((s) => s.key === specialtyKey)
  return diversionBadgeFromStatus(row?.diversionStatus ?? 'open')
}

function specialtyLevelLabel(h: Hospital, specialtyKey: SpecialtyKey): string | null {
  const row = h.specialties?.find((s) => s.key === specialtyKey)
  const level = row?.level?.trim()
  return level && level.length > 0 ? level : null
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a) return b.length
  if (!b) return a.length
  const m = a.length
  const n = b.length
  const prev = new Array(n + 1).fill(0)
  const curr = new Array(n + 1).fill(0)
  for (let j = 0; j <= n; j++) prev[j] = j
  for (let i = 1; i <= m; i++) {
    curr[0] = i
    const ai = a.charCodeAt(i - 1)
    for (let j = 1; j <= n; j++) {
      const cost = ai === b.charCodeAt(j - 1) ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j]
  }
  return prev[n] as number
}

function fuzzyScore(queryRaw: string, candidateRaw: string): number {
  const q = norm(queryRaw)
  const c = norm(candidateRaw)
  if (!q) return 0
  if (!c) return 999
  if (c.includes(q)) return 0
  const qTokens = q.split(' ').filter(Boolean)
  const cTokens = c.split(' ').filter(Boolean)
  let tokenDist = 0
  for (const qt of qTokens) {
    let best = 999
    for (const ct of cTokens) {
      const d = levenshtein(qt, ct)
      if (d < best) best = d
    }
    tokenDist += best === 999 ? qt.length : best
  }
  const whole = levenshtein(q.replace(/\s+/g, ''), c.replace(/\s+/g, ''))
  return Math.min(whole, tokenDist) + Math.max(0, q.length - 6) * 0.15
}

export function RoutingScreen() {
  const { theme } = useTheme()
  const { authFetch } = useAuth()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const numberColor = theme === 'dark' ? '#fff' : '#111827'

  const [onShift, setOnShift] = useState(false)
  const [isHydrating, setIsHydrating] = useState(true)
  const [shiftId, setShiftId] = useState<string | null>(null)
  const [shiftLoading, setShiftLoading] = useState(false)
  const [shiftError, setShiftError] = useState('')
  const [showVehicleModal, setShowVehicleModal] = useState(false)
  const [vehicleUnitInput, setVehicleUnitInput] = useState('')
  const [view, setView] = useState<RoutingView>('buttons')
  const [showStopConfirm, setShowStopConfirm] = useState(false)
  const [showLevelPicker, setShowLevelPicker] = useState(false)
  const [isLoadingRoutes, setIsLoadingRoutes] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchSelectedHospitalIds, setSearchSelectedHospitalIds] = useState<string[]>([])
  const [searchResults, setSearchResults] = useState<
    { hospitalId: string; offloadMinutes: number; travelMinutes: number }[]
  >([])
  const [mapTravelResults, setMapTravelResults] = useState<
    { hospitalId: string; offloadMinutes: number; travelMinutes: number }[]
  >([])
  /** iOS map: which hospital’s anchored callout is shown (real hospital id). */
  const [routingMapSelectedHospitalId, setRoutingMapSelectedHospitalId] = useState<string | null>(null)
  const [specialtyFilter, setSpecialtyFilter] = useState<SpecialtyFilterValue>('any')
  const [mapReady, setMapReady] = useState(false)
  const [userLocation, setUserLocation] = useState<{ lat: number; long: number } | null>(null)
  const [selectedOption, setSelectedOption] = useState<RoutingButtonOption | null>(null)
  const [selectedLevels, setSelectedLevels] = useState<string[]>([])
  const [rankingTitle, setRankingTitle] = useState('')
  const [rankingResults, setRankingResults] = useState<
    { hospitalId: string; offloadMinutes: number; travelMinutes: number; rank: number }[]
  >([])
  const [routeId, setRouteId] = useState<string | null>(null)
  const [navigatingToHospitalId, setNavigatingToHospitalId] = useState<string | null>(null)
  const [arrivalRecorded, setArrivalRecorded] = useState(false)
  const [droppedOffRecorded, setDroppedOffRecorded] = useState(false)
  const [routeError, setRouteError] = useState('')
  const [isDroppingOff, setIsDroppingOff] = useState(false)
  const [showDropoffComplete, setShowDropoffComplete] = useState(false)

  const refreshUserLocation = useCallback(async () => {
    try {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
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
    if (view === 'map') {
      void refreshUserLocation()
    }
  }, [view, refreshUserLocation])

  const hasBackgroundRef = useRef(false)
  const bgReminderSentRef = useRef(false)
  const fgOnlyNoticeSentRef = useRef(false)
  const cancelQueryRef = useRef(false)
  const progressStripeAnim = useRef(new Animated.Value(0)).current
  const [hospitals, setHospitals] = useState<Hospital[]>([])
  const [hospitalsLoading, setHospitalsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isTouchingSearchList, setIsTouchingSearchList] = useState(false)
  const searchPresentedTotals = useMemo(() => {
    return searchSelectedHospitalIds
      .map((id) => {
        const h = hospitals.find((x) => x.id === id)
        if (!h) return null
        const travelMinutes = searchResults.find((r) => r.hospitalId === id)?.travelMinutes ?? 0
        return h.offloadMinutes + travelMinutes
      })
      .filter((v): v is number => typeof v === 'number')
  }, [searchSelectedHospitalIds, hospitals, searchResults])
  const { minSearchTotal, maxSearchTotal } = useMemo(() => {
    if (searchPresentedTotals.length === 0) return { minSearchTotal: 0, maxSearchTotal: 0 }
    return {
      minSearchTotal: Math.min(...searchPresentedTotals),
      maxSearchTotal: Math.max(...searchPresentedTotals),
    }
  }, [searchPresentedTotals])
  const rankingPresentedTotals = useMemo(
    () => rankingResults.map((r) => r.offloadMinutes + r.travelMinutes),
    [rankingResults],
  )
  const { minRankingTotal, maxRankingTotal } = useMemo(() => {
    if (rankingPresentedTotals.length === 0) return { minRankingTotal: 0, maxRankingTotal: 0 }
    return {
      minRankingTotal: Math.min(...rankingPresentedTotals),
      maxRankingTotal: Math.max(...rankingPresentedTotals),
    }
  }, [rankingPresentedTotals])

  useEffect(() => {
    let cancelled = false
    setHospitalsLoading(true)
    authFetch('/hospitals')
      .then(async (r) => {
        if (!r.ok || cancelled) return
        const json = await r.json()
        const rows: ApiHospitalRow[] = Array.isArray(json) ? json : []
        await enrichHospitalRowsWithSpecialties(rows, authFetch)
        if (cancelled) return
        const mapped = rows
          .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
          .map(apiRowToHospital)
        if (!cancelled) setHospitals(mapped)
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setHospitalsLoading(false) })
    return () => { cancelled = true }
  }, [authFetch])

  const applyRoutingFromStorage = useCallback(async () => {
    const r = await loadRoutingState()
    dlog('ui:routingState', {
      routeId: r.routeId,
      navigatingToHospitalId: r.navigatingToHospitalId,
      arrivalRecorded: r.arrivalRecorded,
      droppedOffRecorded: r.droppedOffRecorded,
      arrivalLocalEpochMs: r.arrivalLocalEpochMs,
    })
    setRouteId(r.routeId)
    setNavigatingToHospitalId(r.navigatingToHospitalId)
    setArrivalRecorded(r.arrivalRecorded)
    setDroppedOffRecorded(r.droppedOffRecorded)
    setView((prev) => {
      if (r.routeId && r.navigatingToHospitalId && !r.droppedOffRecorded) return 'activeRoute'
      if (prev === 'activeRoute' && (!r.routeId || !r.navigatingToHospitalId)) return 'buttons'
      return prev
    })
  }, [])

  useEffect(() => {
    void applyRoutingFromStorage()
  }, [applyRoutingFromStorage])

  useEffect(() => {
    return subscribeRoutingPersistence(() => {
      void applyRoutingFromStorage()
      void syncNavigatingHospitalGeofence()
    })
  }, [applyRoutingFromStorage])

  useEffect(() => {
    void syncNavigatingHospitalGeofence()
  }, [routeId, navigatingToHospitalId, arrivalRecorded])

  const hydrateShiftAndRouting = useCallback(async () => {
    try {
    const local = await loadShiftSession()
    if (local) {
      const activeRes = await authFetch('/shifts/active')
      if (activeRes.status === 404) {
        await clearShiftSession()
        await clearAllShiftRelatedStorage()
        await stopShiftLocationTracking()
        setOnShift(false)
        setShiftId(null)
        await applyRoutingFromStorage()
        setIsHydrating(false)
        return
      }
      if (activeRes.ok) {
        const data = (await activeRes.json().catch(() => null)) as { shift_id?: string; ambulance_id?: string } | null
        if (!data) {
          await applyRoutingFromStorage()
          setIsHydrating(false)
          return
        }
        const sid = data.shift_id as string
        const amb = data.ambulance_id as string
        if (amb) {
          await saveShiftSession({
            shiftId: sid,
            ambulanceId: amb,
            startedAt: local.startedAt,
          })
        }
        setShiftId(sid)
        setOnShift(true)
        const snap = await loadHospitalSnapshot()
        if (!snap || snap.shiftId !== sid) {
          const hr = await authFetch('/hospitals')
          if (hr.ok) {
            const json = await hr.json()
            const rows: ApiHospitalRow[] = Array.isArray(json) ? json : []
            await enrichHospitalRowsWithSpecialties(rows, authFetch)
            const mapped = rows
              .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
              .map(apiRowToHospital)
            setHospitals(mapped)
            await saveHospitalSnapshot(sid, mapped)
          }
        }
        let locStarted = false
        try {
          locStarted = await Location.hasStartedLocationUpdatesAsync(SHIFT_LOCATION_TASK)
        } catch {
          locStarted = false
        }
        if (!locStarted) {
          const locRes = await startShiftLocationTracking()
          hasBackgroundRef.current = locRes.backgroundGranted
          if (locRes.foregroundFallback && !fgOnlyNoticeSentRef.current) {
            fgOnlyNoticeSentRef.current = true
            void notifyForegroundOnlyLocationMode()
          }
        } else {
          // Sync current background permission if tracking was already started
          const bgPerm = await Location.getBackgroundPermissionsAsync()
          hasBackgroundRef.current = bgPerm.status === 'granted'
        }
        await applyRoutingFromStorage()
        setIsHydrating(false)
        return
      }
      setShiftId(local.shiftId)
      setOnShift(true)
      let locStartedOffline = false
      try {
        locStartedOffline = await Location.hasStartedLocationUpdatesAsync(SHIFT_LOCATION_TASK)
      } catch {
        locStartedOffline = false
      }
      if (!locStartedOffline) {
        const locRes = await startShiftLocationTracking()
        hasBackgroundRef.current = locRes.backgroundGranted
        if (locRes.foregroundFallback && !fgOnlyNoticeSentRef.current) {
          fgOnlyNoticeSentRef.current = true
          void notifyForegroundOnlyLocationMode()
        }
      } else {
        const bgPerm = await Location.getBackgroundPermissionsAsync()
        hasBackgroundRef.current = bgPerm.status === 'granted'
      }
      await applyRoutingFromStorage()
      setIsHydrating(false)
      return
    }

    const activeRes = await authFetch('/shifts/active')
    if (activeRes.ok) {
      const data = (await activeRes.json().catch(() => null)) as { shift_id?: string; ambulance_id?: string } | null
      if (!data) {
        await applyRoutingFromStorage()
        setIsHydrating(false)
        return
      }
      const sid = data.shift_id as string
      const amb = data.ambulance_id as string
      if (amb) {
        await saveShiftSession({
          shiftId: sid,
          ambulanceId: amb,
          startedAt: new Date().toISOString(),
        })
      }
      setShiftId(sid)
      setOnShift(true)
      const hr = await authFetch('/hospitals')
      if (hr.ok) {
        const json = await hr.json()
        const rows: ApiHospitalRow[] = Array.isArray(json) ? json : []
        await enrichHospitalRowsWithSpecialties(rows, authFetch)
        const mapped = rows
          .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
          .map(apiRowToHospital)
        setHospitals(mapped)
        await saveHospitalSnapshot(sid, mapped)
      }
      let locStartedNoLocal = false
      try {
        locStartedNoLocal = await Location.hasStartedLocationUpdatesAsync(SHIFT_LOCATION_TASK)
      } catch {
        locStartedNoLocal = false
      }
      if (!locStartedNoLocal) {
        const locRes = await startShiftLocationTracking()
        hasBackgroundRef.current = locRes.backgroundGranted
        if (locRes.foregroundFallback && !fgOnlyNoticeSentRef.current) {
          fgOnlyNoticeSentRef.current = true
          void notifyForegroundOnlyLocationMode()
        }
      } else {
        const bgPerm = await Location.getBackgroundPermissionsAsync()
        hasBackgroundRef.current = bgPerm.status === 'granted'
      }
    }
    await applyRoutingFromStorage()
    setIsHydrating(false)
    } catch (e) {
      console.error('RoutingScreen: hydrateShiftAndRouting failed', e)
      try {
        await applyRoutingFromStorage()
      } catch {
        // ignore
      } finally {
        setIsHydrating(false)
      }
    }
  }, [authFetch, applyRoutingFromStorage])

  const clearEndedShiftLocallyAndShowStart = useCallback(async (userMessage?: string) => {
    await stopShiftLocationTracking()
    await cancelAllScheduledNotifications()
    await dismissAllPresentedNotifications()
    await clearShiftSession()
    await clearAllShiftRelatedStorage()
    hasBackgroundRef.current = false
    bgReminderSentRef.current = false
    fgOnlyNoticeSentRef.current = false
    void notifyShiftTrackingEnded()
    setOnShift(false)
    setShiftId(null)
    setShowStopConfirm(false)
    setView('buttons')
    setSelectedOption(null)
    setSelectedLevels([])
    setRankingTitle('')
    setRankingResults([])
    setSearchQuery('')
    setSearchSelectedHospitalIds([])
    setSearchResults([])
    setShowLevelPicker(false)
    setRouteId(null)
    setNavigatingToHospitalId(null)
    setArrivalRecorded(false)
    setDroppedOffRecorded(false)
    setShowDropoffComplete(false)
    setRouteError('')
    setShiftError(
      userMessage?.trim() ||
        'Your shift has ended. Start a new shift to continue routing.',
    )
    await applyRoutingFromStorage()
  }, [applyRoutingFromStorage])

  useEffect(() => {
    void hydrateShiftAndRouting()
  }, [hydrateShiftAndRouting])

  const fetchAndApplyHospitals = useCallback(async () => {
    const hr = await authFetch('/hospitals')
    if (!hr.ok) return
    const json = await hr.json()
    const rows: ApiHospitalRow[] = Array.isArray(json) ? json : []
    await enrichHospitalRowsWithSpecialties(rows, authFetch)
    const mapped = rows
      .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
      .map(apiRowToHospital)
    setHospitals(mapped)
    const local = await loadShiftSession()
    if (local?.shiftId) {
      await saveHospitalSnapshot(local.shiftId, mapped)
    }
  }, [authFetch])

  const refreshHospitals = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await fetchAndApplyHospitals()
    } catch {
      // ignore refresh failures and keep existing list
    } finally {
      setIsRefreshing(false)
    }
  }, [fetchAndApplyHospitals])

  const finalizeAfterSuccessfulDropoff = useCallback(async () => {
    await clearPendingDropoff()
    await saveRoutingState({
      routeId: null,
      navigatingToHospitalId: null,
      arrivalRecorded: false,
      droppedOffRecorded: true,
    })
    await dismissDropOffPromptNotifications()
    setShowDropoffComplete(true)
    await refreshHospitals()
    await new Promise((resolve) => setTimeout(resolve, 900))
    await clearSuggestionsSnapshot()
    setView('buttons')
    setRouteId(null)
    setNavigatingToHospitalId(null)
    setArrivalRecorded(false)
    setDroppedOffRecorded(true)
    setShowDropoffComplete(false)
    setRankingTitle('')
    setRankingResults([])
    setSelectedOption(null)
    setSelectedLevels([])
  }, [refreshHospitals])

  const flushPendingDropoffIfAny = useCallback(async () => {
    const did = await tryFlushPendingDropoff(authFetch)
    if (did) {
      await finalizeAfterSuccessfulDropoff()
    }
  }, [authFetch, finalizeAfterSuccessfulDropoff])

  const pullToRefreshRouting = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await hydrateShiftAndRouting()
      await fetchAndApplyHospitals()
      const geo = await runForcedGeofenceCheckFromPullRefresh()
      await applyRoutingFromStorage()
      if (geo === 'recorded') {
        setRouteError('')
      } else if (geo === 'still_outside') {
        setRouteError('')
      } else if (geo === 'location_error') {
        setRouteError('Could not read GPS for geofence check. Check location permissions.')
      }
    } catch {
      // keep existing state on failure
    } finally {
      setIsRefreshing(false)
    }
  }, [hydrateShiftAndRouting, fetchAndApplyHospitals, applyRoutingFromStorage])

  const cancelCalculating = useCallback(() => {
    cancelQueryRef.current = true
    setIsLoadingRoutes(false)
    void resetSelectionToButtons()
  }, [resetSelectionToButtons])

  useEffect(() => {
    const sub = AppState.addEventListener('change', async (state) => {
      if (state === 'active') {
        void flushPendingDropoffIfAny()
        // Background task writes can happen in a separate JS runtime on Android.
        // Refresh persisted routing state when app resumes so arrival/drop-off UI stays in sync.
        void applyRoutingFromStorage()
        void syncNavigatingHospitalGeofence()
      }
      if (state === 'background' || state === 'inactive') {
        if (onShift && !bgReminderSentRef.current) {
          // Live check background permission before notifying
          const bgPerm = await Location.getBackgroundPermissionsAsync()
          const granted = bgPerm.status === 'granted'
          hasBackgroundRef.current = granted
          
          if (!granted) {
            bgReminderSentRef.current = true
            void notifyBackgroundLocationReminder()
          }
        }
      }
    })
    return () => sub.remove()
  }, [onShift, flushPendingDropoffIfAny, applyRoutingFromStorage])

  useEffect(() => {
    if (view !== 'activeRoute') return
    const id = setInterval(() => {
      void applyRoutingFromStorage()
    }, 2000)
    return () => clearInterval(id)
  }, [view, applyRoutingFromStorage])

  useEffect(() => {
    if (view !== 'activeRoute') {
      progressStripeAnim.stopAnimation()
      return
    }
    progressStripeAnim.setValue(0)
    const loop = Animated.loop(
      Animated.timing(progressStripeAnim, { toValue: 1, duration: 1200, useNativeDriver: true }),
    )
    loop.start()
    return () => loop.stop()
  }, [view, progressStripeAnim])

  const bottomPad = spacing.tabBarHeight + Math.max(insets.bottom, 8) + 80
  const issueBtnStyle = [styles.issueBtn, { backgroundColor: c.cardBg, borderColor: c.cardBorder }]

  const levelOptions = useMemo(() => {
    const key = selectedOption?.specialtyKey
    if (!key) return []
    return ROUTING_SPECIALTY_LEVEL_OPTIONS[key] ?? []
  }, [selectedOption])

  const getRouteOriginCoords = useCallback(async (): Promise<{ lat: number; lng: number }> => {
    const now = Date.now()

    const meta = await loadLocationMeta().catch(() => null)
    if (
      meta &&
      Number.isFinite(meta.lastLat) &&
      Number.isFinite(meta.lastLng) &&
      meta.lastTelemetryAt != null &&
      now - meta.lastTelemetryAt <= ROUTE_ORIGIN_MAX_AGE_MS
    ) {
      return { lat: meta.lastLat as number, lng: meta.lastLng as number }
    }

    const lastKnown = await Location.getLastKnownPositionAsync().catch(() => null)
    if (
      lastKnown &&
      Number.isFinite(lastKnown.coords.latitude) &&
      Number.isFinite(lastKnown.coords.longitude)
    ) {
      return {
        lat: lastKnown.coords.latitude,
        lng: lastKnown.coords.longitude,
      }
    }

    const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
    return {
      lat: current.coords.latitude,
      lng: current.coords.longitude,
    }
  }, [])

  const runQuery = async (option: RoutingButtonOption, levels: string[] = []) => {
    if (!shiftId) return
    cancelQueryRef.current = false
    setIsLoadingRoutes(true)
    setRouteError('')
    try {
      const { lat, lng } = await getRouteOriginCoords()
      const hospitalSpecialty =
        option.queryMode === 'specialty' && option.specialtyKey ? option.specialtyKey : undefined
      const res = await authFetch('/routes', {
        method: 'POST',
        body: JSON.stringify({
          shiftId,
          lat,
          lng,
          queryMode: option.queryMode,
          ...(hospitalSpecialty ? { hospitalSpecialty } : {}),
        }),
      })
      if (cancelQueryRef.current) {
        setIsLoadingRoutes(false)
        return
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => null)
        const apiErr = extractApiErrorString(errBody)
        if (isEndedShiftApiErrorMessage(apiErr)) {
          await clearEndedShiftLocallyAndShowStart(apiErr)
          return
        }
        setRouteError(apiErr || `Could not load routes (${res.status})`)
        return
      }
      const data = await res.json()
      const rid = data.route_id as string
      const rawSug: ApiSuggestionRow[] = Array.isArray(data.suggestions) ? data.suggestions : []
      let ranked = rawSug.map((s) => ({
        hospitalId: s.hospital_id,
        offloadMinutes: s.hospital_wall_time_minutes,
        travelMinutes: s.estimated_travel_minutes,
        rank: s.suggestion_rank,
      }))

      if (option.queryMode === 'specialty' && option.specialtyKey && levels.length > 0) {
        const sk = option.specialtyKey
        ranked = ranked
          .filter((row) => {
            const h = hospitals.find((x) => x.id === row.hospitalId)
            if (!h) return false
            const spec = h.specialties?.find((s) => s.key === sk)
            const lv = spec?.level?.trim() ?? ''
            return lv.length > 0 && levels.includes(lv)
          })
          .map((row, idx) => ({ ...row, rank: idx + 1 }))
      }

      await saveSuggestionsSnapshot({
        rankingTitle: option.title,
        rows: ranked.map((row) => ({
          hospitalId: row.hospitalId,
          offloadMinutes: row.offloadMinutes,
          travelMinutes: row.travelMinutes,
          rank: row.rank,
        })),
        selectedOptionId: option.id,
        selectedLevels: [...levels],
      })

      await saveRoutingState({
        routeId: rid,
        navigatingToHospitalId: null,
        arrivalRecorded: false,
        droppedOffRecorded: false,
      })
      if (cancelQueryRef.current) {
        setIsLoadingRoutes(false)
        return
      }
      setRouteId(rid)
      setNavigatingToHospitalId(null)
      setArrivalRecorded(false)
      setDroppedOffRecorded(false)
      setRankingTitle(option.title)
      setRankingResults(ranked)
      setView('ranking')
    } catch {
      setRouteError('Could not load routes. Check location permissions and try again.')
    } finally {
      setIsLoadingRoutes(false)
    }
  }

  const fetchSearchResultsTravelTimes = async (hospitalIds: string[]) => {
    if (!shiftId) return
    if (hospitalIds.length === 0) {
      setSearchResults([])
      return
    }
    try {
      const { lat, lng } = await getRouteOriginCoords()
      const hospitalSpecialty =
        selectedOption?.queryMode === 'specialty' && selectedOption.specialtyKey
          ? selectedOption.specialtyKey
          : undefined
      const res = await authFetch('/routes', {
        method: 'POST',
        body: JSON.stringify({
          shiftId,
          lat,
          lng,
          hospitalIds,
          ...(hospitalSpecialty ? { hospitalSpecialty } : {}),
        }),
      })
      if (!res.ok) return
      const data = await res.json()
      const rawSug: ApiSuggestionRow[] = Array.isArray(data.suggestions) ? data.suggestions : []
      const results = rawSug.map((s) => ({
        hospitalId: s.hospital_id,
        offloadMinutes: s.hospital_wall_time_minutes,
        travelMinutes: s.estimated_travel_minutes,
      }))
      setSearchResults(results)
    } catch {
      // If API call fails, keep existing results
    }
  }

  const openStartShiftModal = () => {
    setShiftError('')
    setVehicleUnitInput('')
    setShowVehicleModal(true)
  }

  const confirmStartShift = async () => {
    const trimmed = vehicleUnitInput.trim()
    if (!trimmed) {
      setShiftError('Enter a vehicle unit identifier.')
      return
    }
    if (shiftLoading) return
    setShiftLoading(true)
    setShiftError('')
    try {
      const res = await authFetch('/shifts', {
        method: 'POST',
        body: JSON.stringify({ vehicleNumber: trimmed }),
      })
      if (!res.ok) {
        const errBody = await res.json().catch(() => null)
        const msg =
          errBody?.error ?? errBody?.message ?? `Failed to start shift (${res.status})`
        setShiftError(msg)
        return
      }
      const data = await res.json()
      const sid = data.shift_id as string
      const amb = data.ambulance_id as string
      if (!amb) {
        setShiftError('Shift started but ambulance id was missing. Try again or contact support.')
        return
      }
      await saveShiftSession({
        shiftId: sid,
        ambulanceId: amb,
        startedAt: new Date().toISOString(),
      })
      let list = hospitals
      if (list.length === 0) {
        const hr = await authFetch('/hospitals')
        if (hr.ok) {
          const json = await hr.json()
          const rows: ApiHospitalRow[] = Array.isArray(json) ? json : []
          await enrichHospitalRowsWithSpecialties(rows, authFetch)
          list = rows
            .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
            .map(apiRowToHospital)
          setHospitals(list)
        }
      }
      await saveHospitalSnapshot(sid, list)
      const locRes = await startShiftLocationTracking()
      hasBackgroundRef.current = locRes.backgroundGranted
      bgReminderSentRef.current = false
      if (locRes.foregroundFallback && !fgOnlyNoticeSentRef.current) {
        fgOnlyNoticeSentRef.current = true
        await notifyForegroundOnlyLocationMode()
      }
      if (locRes.ok) {
        await notifyShiftTrackingStarted()
      }
      setShiftId(sid)
      setOnShift(true)
      setShowVehicleModal(false)
      setView('buttons')
      setSelectedOption(null)
      setSelectedLevels([])
      setRankingResults([])
      setSearchQuery('')
      setSearchSelectedHospitalIds([])
      setSearchResults([])
      setShowLevelPicker(false)
      await clearSuggestionsSnapshot()
      await saveRoutingState({
        routeId: null,
        navigatingToHospitalId: null,
        arrivalRecorded: false,
        droppedOffRecorded: false,
      })
      setRouteId(null)
      setNavigatingToHospitalId(null)
      setArrivalRecorded(false)
      setDroppedOffRecorded(false)
    } catch (err) {
      setShiftError(err instanceof Error ? err.message : 'Unable to start shift')
    } finally {
      setShiftLoading(false)
    }
  }

  async function resetSelectionToButtons() {
    const persisted = await loadRoutingState()
    const activeRouteId = routeId ?? persisted.routeId
    if (activeRouteId) {
      await authFetch(`/routes/${activeRouteId}`, { method: 'DELETE' }).catch(() => {})
      // Refresh hospital counters (en route / at hospital) after deleting the active route.
      const hr = await authFetch('/hospitals').catch(() => null)
      if (hr?.ok) {
        const json = await hr.json()
        const rows: ApiHospitalRow[] = Array.isArray(json) ? json : []
        await enrichHospitalRowsWithSpecialties(rows, authFetch)
        const mapped = rows
          .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
          .map(apiRowToHospital)
        setHospitals(mapped)
      }
    }

    setSelectedOption(null)
    setSelectedLevels([])
    setRankingTitle('')
    setRankingResults([])
    setSearchQuery('')
    setSearchSelectedHospitalIds([])
    setSearchResults([])
    setMapTravelResults([])
    setRoutingMapSelectedHospitalId(null)
    setShowLevelPicker(false)
    setView('buttons')
    setRouteError('')
    setRouteId(null)
    setNavigatingToHospitalId(null)
    setArrivalRecorded(false)
    setDroppedOffRecorded(false)
    await saveRoutingState({
      routeId: null,
      navigatingToHospitalId: null,
      arrivalRecorded: false,
      droppedOffRecorded: false,
    })
    await clearSuggestionsSnapshot()
  }

  const exitFromActiveRouteToSuggestions = useCallback(async () => {
    const persisted = await loadRoutingState()
    const activeRouteId = routeId ?? persisted.routeId
    if (activeRouteId) {
      await authFetch(`/routes/${activeRouteId}`, { method: 'DELETE' }).catch(() => {})
      const hr = await authFetch('/hospitals').catch(() => null)
      if (hr?.ok) {
        const json = await hr.json()
        const rows: ApiHospitalRow[] = Array.isArray(json) ? json : []
        await enrichHospitalRowsWithSpecialties(rows, authFetch)
        const mapped = rows
          .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
          .map(apiRowToHospital)
        setHospitals(mapped)
      }
    }

    await saveRoutingState({
      routeId: null,
      navigatingToHospitalId: null,
      arrivalRecorded: false,
      droppedOffRecorded: false,
    })
    setRouteId(null)
    setNavigatingToHospitalId(null)
    setArrivalRecorded(false)
    setDroppedOffRecorded(false)
    setRouteError('')

    let snap = await loadSuggestionsSnapshot()
    if (!snap || snap.rows.length === 0) {
      const lr = await authFetch('/routes/suggestions/latest')
      if (lr.ok) {
        const data = await lr.json()
        const raw: ApiSuggestionRow[] = Array.isArray(data.suggestions) ? data.suggestions : []
        if (raw.length > 0) {
          snap = {
            rankingTitle: 'Suggested hospitals',
            rows: raw.map((s) => ({
              hospitalId: s.hospital_id,
              offloadMinutes: s.hospital_wall_time_minutes,
              travelMinutes: s.estimated_travel_minutes,
              rank: s.suggestion_rank,
            })),
            selectedOptionId: null,
            selectedLevels: [],
          }
        }
      }
    }

    if (snap && snap.rows.length > 0) {
      const opt = snap.selectedOptionId ? findRoutingButtonOptionById(snap.selectedOptionId) : null
      setSelectedOption(opt)
      setSelectedLevels(snap.selectedLevels ?? [])
      setRankingTitle(snap.rankingTitle || 'Suggested hospitals')
      const mappedResults = snap.rows.map((row) => ({
        hospitalId: row.hospitalId,
        offloadMinutes: row.offloadMinutes,
        travelMinutes: row.travelMinutes,
        rank: row.rank,
      }))
      setRankingResults(mappedResults)
      setSearchQuery('')
      setShowLevelPicker(false)

      if (opt?.targetView === 'search') {
        setSearchSelectedHospitalIds(snap.rows.map((r) => r.hospitalId))
        setSearchResults(mappedResults)
        setView('search')
      } else if (opt?.targetView === 'map') {
        setMapTravelResults(mappedResults)
        setView('map')
      } else {
        setSearchSelectedHospitalIds([])
        setSearchResults([])
        setView('ranking')
      }
    } else {
      setSelectedOption(null)
      setSelectedLevels([])
      setRankingTitle('')
      setRankingResults([])
      setView('buttons')
    }
  }, [authFetch, routeId])

  // Android back: level picker, calculating, active route → restore suggestions, other views → full reset
  useFocusEffect(
    useCallback(() => {
      void flushPendingDropoffIfAny()
    }, [flushPendingDropoffIfAny]),
  )

  useFocusEffect(
    useCallback(() => {
      if (!showLevelPicker && !isLoadingRoutes && view === 'buttons') return undefined
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (isLoadingRoutes) {
          cancelCalculating()
        } else if (showLevelPicker) {
          setShowLevelPicker(false)
        } else if (view === 'activeRoute') {
          void exitFromActiveRouteToSuggestions()
        } else if (view !== 'buttons') {
          void resetSelectionToButtons()
        }
        return true
      })
      return () => subscription.remove()
    }, [showLevelPicker, isLoadingRoutes, view, cancelCalculating, resetSelectionToButtons, exitFromActiveRouteToSuggestions]),
  )

  const onPressButtonOption = (option: RoutingButtonOption) => {
    setSelectedOption(option)
    setSearchQuery('')
    setSearchSelectedHospitalIds([])
    setSearchResults([])
    if (option.targetView === 'search') {
      setView('search')
      return
    }
    if (option.targetView === 'map') {
      setView('map')
      setMapTravelResults([])
      return
    }
    if (option.requiresLevelSelection && option.specialtyKey) {
      const defaults = ROUTING_SPECIALTY_LEVEL_OPTIONS[option.specialtyKey] ?? []
      setSelectedLevels(defaults)
      setShowLevelPicker(true)
      return
    }
    setSelectedLevels([])
    void runQuery(option, [])
  }

  const handleGetDirectionsForHospital = async (hospitalId: string) => {
    const session = await loadShiftSession()
    const effectiveShiftId = shiftId ?? session?.shiftId ?? null
    if (!effectiveShiftId) {
      setRouteError('Shift not ready. Open Routing until your shift loads, or start a new shift.')
      return
    }
    setRouteError('')
    const persisted = await loadRoutingState()
    if (
      persisted.navigatingToHospitalId &&
      persisted.navigatingToHospitalId !== hospitalId
    ) {
      setRouteError('Finish the current run (record drop-off) before navigating to another hospital.')
      return
    }
    try {
      const { lat, lng } = await getRouteOriginCoords()
      let rid = routeId ?? persisted.routeId
      let createdNewRoute = false
      if (!rid) {
        const hids =
          view === 'search'
            ? searchSelectedHospitalIds
            : view === 'map'
              ? mapTravelResults.map((r) => r.hospitalId)
              : undefined

        const res = await authFetch('/routes', {
          method: 'POST',
          body: JSON.stringify({
            shiftId: effectiveShiftId,
            lat,
            lng,
            ...(hids && hids.length > 0 ? { hospitalIds: hids } : {}),
          }),
        })
        if (!res.ok) {
          const errBody = await res.json().catch(() => null)
          const apiErr = extractApiErrorString(errBody)
          if (isEndedShiftApiErrorMessage(apiErr)) {
            await clearEndedShiftLocallyAndShowStart(apiErr)
            return
          }
          setRouteError(apiErr || `Could not start route (${res.status})`)
          return
        }
        const data = await res.json()
        rid = data.route_id as string
        createdNewRoute = true
        const rawSugPost: ApiSuggestionRow[] = Array.isArray(data.suggestions) ? data.suggestions : []
        if (rawSugPost.length > 0) {
          await saveSuggestionsSnapshot({
            rankingTitle: selectedOption?.title ?? 'Suggested hospitals',
            rows: rawSugPost.map((s) => ({
              hospitalId: s.hospital_id,
              offloadMinutes: s.hospital_wall_time_minutes,
              travelMinutes: s.estimated_travel_minutes,
              rank: s.suggestion_rank,
            })),
            selectedOptionId: selectedOption?.id ?? null,
            selectedLevels: [...selectedLevels],
          })
        }
        await saveRoutingState({
          routeId: rid,
          navigatingToHospitalId: null,
          arrivalRecorded: false,
          droppedOffRecorded: false,
        })
        setRouteId(rid)
        setNavigatingToHospitalId(null)
        setArrivalRecorded(false)
        setDroppedOffRecorded(false)
      }
      const put = await authFetch(`/routes/${rid}`, {
        method: 'PUT',
        body: JSON.stringify({ navigatingToHospitalId: hospitalId }),
      })
      if (!put.ok) {
        const errBody = await put.json().catch(() => null)
        const apiErr = extractApiErrorString(errBody)
        if (isEndedShiftApiErrorMessage(apiErr)) {
          await clearEndedShiftLocallyAndShowStart(apiErr)
          return
        }
        setRouteError(apiErr || `Could not set destination (${put.status})`)
        return
      }
      await saveRoutingState({
        routeId: rid,
        navigatingToHospitalId: hospitalId,
        arrivalRecorded: createdNewRoute ? false : persisted.arrivalRecorded,
        droppedOffRecorded: createdNewRoute ? false : persisted.droppedOffRecorded,
      })
      setRouteId(rid)
      setNavigatingToHospitalId(hospitalId)
      setView('activeRoute')
      void syncNavigatingHospitalGeofence()
      const h = hospitals.find((x) => x.id === hospitalId)
      if (h) openInMaps(h.address)
    } catch {
      setRouteError('Navigation request failed. Check connection and permissions.')
    }
  }

  const routingPhaseLabel = useMemo(() => {
    if (!onShift) return ''
    if (!navigatingToHospitalId) return ''
    if (showDropoffComplete) return 'Route complete'
    if (arrivalRecorded) {
      return 'Arrived — confirm drop-off below or use the notification action'
    }
    return 'En route — telemetry and geofence tracking are active'
  }, [onShift, navigatingToHospitalId, arrivalRecorded, showDropoffComplete])

  const handleDroppedOffPatient = async () => {
    const persisted = await loadRoutingState()
    const activeRouteId = routeId ?? persisted.routeId
    if (!activeRouteId) return
    setIsDroppingOff(true)
    setRouteError('')
    try {
      const prep = await prepareDropoffPayload(activeRouteId)
      if (!prep.ok) {
        setRouteError(prep.message)
        return
      }
      const sent = await sendDropoffPut(authFetch, prep.routeId, prep.dropoffOffsetSeconds)
      if (!sent.ok) {
        if (isEndedShiftApiErrorMessage(sent.errorText)) {
          await clearEndedShiftLocallyAndShowStart(sent.errorText)
          return
        }
        setRouteError(sent.errorText || `Could not record drop-off (${sent.status})`)
        return
      }
      await finalizeAfterSuccessfulDropoff()
    } catch {
      setRouteError('Could not record drop-off. Please try again.')
    } finally {
      setIsDroppingOff(false)
    }
  }

  const activeRouteProgress = showDropoffComplete ? 100 : arrivalRecorded ? 67 : 33
  const activeRouteStatusText = showDropoffComplete
    ? 'Route complete'
    : arrivalRecorded
      ? 'Holding wall'
      : 'En route'
  const progressStripeTranslateX = progressStripeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-48, 0],
  })

  const openInMaps = (address: string) => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`
    Linking.openURL(url).catch(() => {})
  }

  const callHospital = (phone?: string) => {
    if (!phone) return
    const cleaned = phone.replace(/[^\d+]/g, '')
    Linking.openURL(`tel:${cleaned}`).catch(() => {})
  }

  const filteredHospitals =
    searchQuery.trim().length > 0
      ? hospitals
          .filter((h) => !searchSelectedHospitalIds.includes(h.id))
          .map((h) => ({ h, score: fuzzyScore(searchQuery, h.name) }))
          .filter(({ score }) => score <= 4)
          .sort((a, b) => a.score - b.score || a.h.name.localeCompare(b.h.name))
          .slice(0, 10)
          .map(({ h }) => h)
      : []

  const isSearchListVisible = view === 'search' && filteredHospitals.length > 0

  useEffect(() => {
    if (!isSearchListVisible && isTouchingSearchList) {
      setIsTouchingSearchList(false)
    }
  }, [isSearchListVisible, isTouchingSearchList])

  const { minOffloadGlobal, maxOffloadGlobal } = useMemo(() => {
    if (hospitals.length === 0) return { minOffloadGlobal: 0, maxOffloadGlobal: 0 }
    const offloads = hospitals.map((h) => h.offloadMinutes)
    return {
      minOffloadGlobal: Math.min(...offloads),
      maxOffloadGlobal: Math.max(...offloads),
    }
  }, [hospitals])

  const fetchMapTravelTimes = async (hospitalId: string) => {
    if (!shiftId) return
    try {
      const { lat, lng } = await getRouteOriginCoords()
      const res = await authFetch('/routes', {
        method: 'POST',
        body: JSON.stringify({
          shiftId,
          lat,
          lng,
          hospitalIds: [hospitalId],
        }),
      })
      if (!res.ok) return
      const data = await res.json()
      const rawSug: ApiSuggestionRow[] = Array.isArray(data.suggestions) ? data.suggestions : []
      const results = rawSug.map((s) => ({
        hospitalId: s.hospital_id,
        offloadMinutes: s.hospital_wall_time_minutes,
        travelMinutes: s.estimated_travel_minutes,
      }))
      setMapTravelResults(results)
    } catch {
      // ignore
    }
  }

  const mapResultsTotal = useMemo(() => {
    return mapTravelResults.map((r) => r.offloadMinutes + r.travelMinutes)
  }, [mapTravelResults])
  const { minMapTotal, maxMapTotal } = useMemo(() => {
    if (mapResultsTotal.length === 0) return { minMapTotal: 0, maxMapTotal: 0 }
    return {
      minMapTotal: Math.min(...mapResultsTotal),
      maxMapTotal: Math.max(...mapResultsTotal),
    }
  }, [mapResultsTotal])

  const getGlobalColor = useCallback(
    (mins: number) => getOffloadTimeColor(mins, minOffloadGlobal, maxOffloadGlobal),
    [minOffloadGlobal, maxOffloadGlobal],
  )

  const getRankingColor = useCallback(
    (mins: number) => getOffloadTimeColor(mins, minRankingTotal, maxRankingTotal),
    [minRankingTotal, maxRankingTotal],
  )

  const getSearchColor = useCallback(
    (mins: number) => getOffloadTimeColor(mins, minSearchTotal, maxSearchTotal),
    [minSearchTotal, maxSearchTotal],
  )

  const getMapColor = useCallback(
    (h: MapHospital) => {
      const total = h.offloadMinutes + (h.travelMinutes ?? 0)
      if (view === 'ranking' && rankingResults.length > 0) {
        return getOffloadTimeColor(total, minRankingTotal, maxRankingTotal)
      }
      if (view === 'search' && searchSelectedHospitalIds.length > 0) {
        return getOffloadTimeColor(total, minSearchTotal, maxSearchTotal)
      }
      if (h.travelMinutes != null) {
        return getOffloadTimeColor(total, minMapTotal, maxMapTotal)
      }
      return getOffloadTimeColor(h.offloadMinutes, minOffloadGlobal, maxOffloadGlobal)
    },
    [
      view,
      rankingResults.length,
      searchSelectedHospitalIds.length,
      minRankingTotal,
      maxRankingTotal,
      minSearchTotal,
      maxSearchTotal,
      minMapTotal,
      maxMapTotal,
      minOffloadGlobal,
      maxOffloadGlobal,
    ],
  )

  const filteredHospitalsForMap = useMemo(() => {
    if (specialtyFilter === 'any') return hospitals
    return hospitals.filter((h) => {
      const rows = h.specialties ?? []
      const present = new Set(rows.map((r) => r.key))
      return present.has(specialtyFilter)
    })
  }, [hospitals, specialtyFilter])

  const mapHospitalsForRouting = useMemo((): MapHospital[] => {
    return filteredHospitalsForMap.map((h) => {
      const stableIdx = hospitals.findIndex((x) => x.id === h.id)
      const idNum =
        stableIdx >= 0 ? stableIdx + 1 : 1_000_000 + filteredHospitalsForMap.indexOf(h)
      const r =
        rankingResults.find((x) => x.hospitalId === h.id) ||
        searchResults.find((x) => x.hospitalId === h.id) ||
        mapTravelResults.find((x) => x.hospitalId === h.id)

      return {
        id: idNum,
        hospitalId: h.id,
        name: h.name,
        lat: h.lat,
        long: h.long,
        radiusMeters: h.geofenceRadiusMeters ?? 200,
        offloadMinutes: h.offloadMinutes,
        travelMinutes: r?.travelMinutes,
        inboundAmbulances: h.enRouteNum ?? 0,
        atHospitalNum: h.atHospitalNum ?? 0,
        phone: h.phone,
        specialties: h.specialties,
      }
    })
  }, [filteredHospitalsForMap, hospitals, rankingResults, searchResults, mapTravelResults])

  const routingCalloutRenderRef = useRef<(h: MapHospital) => ReactNode | null>((_h) => null)

  const IOS_ROUTING_CALLOUT_TOP_SPACER = 168

  routingCalloutRenderRef.current = (mh: MapHospital) => {
    const hid = mh.hospitalId
    if (!hid) return null
    const h = hospitals.find((x) => x.id === hid)
    if (!h) return null
    const r = mapTravelResults.find((x) => x.hospitalId === hid)
    if (!r) {
      return (
        <View style={{ width: 304 }} collapsable={false}>
          <View style={{ height: IOS_ROUTING_CALLOUT_TOP_SPACER }} collapsable={false} />
          <View
            style={{
              minHeight: 220,
              paddingTop: 12,
              paddingBottom: 12,
              alignItems: 'center',
            }}
            collapsable={false}
          >
            <ActivityIndicator color={c.textMuted} />
            <Text style={{ color: c.textMuted, marginTop: 8, fontSize: 13 }}>Loading route times…</Text>
          </View>
        </View>
      )
    }
    const sk = selectedOption?.specialtyKey
    const div = diversionForHospitalAndSpecialty(h, sk)
    const levelLabel = sk ? specialtyLevelLabel(h, sk) : null
    const diversionLabel = levelLabel ? `${levelLabel} ${div.label}` : div.label
    return (
      <View style={{ width: 304 }} collapsable={false}>
        <View style={{ height: IOS_ROUTING_CALLOUT_TOP_SPACER }} collapsable={false} />
        <HospitalOffloadCard
          name={h.name}
          offloadMinutes={r.offloadMinutes}
          travelMinutes={r.travelMinutes}
          ambulancesEnRoute={h.enRouteNum ?? 0}
          ambulancesAtHospital={h.atHospitalNum ?? 0}
          diversionLabel={diversionLabel}
          diversionBadgeBg={div.bg}
          diversionTextColor={div.fg}
          badgeBorderColor={getMapColor(mh)}
          badgeTextColor={numberColor}
          onOpenMaps={() => void handleGetDirectionsForHospital(h.id)}
          onCall={h.phone ? () => callHospital(h.phone) : undefined}
          showDiversionStatus={false}
          specialties={h.specialties}
          compactInCallout
        />
      </View>
    )
  }

  const stableIosRoutingCallout = useCallback((h: MapHospital) => routingCalloutRenderRef.current(h), [])

  const iosRoutingCalloutContentKey = useMemo(() => {
    if (!routingMapSelectedHospitalId) return 0
    const r = mapTravelResults.find((x) => x.hospitalId === routingMapSelectedHospitalId)
    if (r) return `${r.offloadMinutes}|${r.travelMinutes}`
    return 'pending'
  }, [routingMapSelectedHospitalId, mapTravelResults])

  useEffect(() => {
    if (view !== 'map') setRoutingMapSelectedHospitalId(null)
  }, [view])

  if (view === 'map') {
    return (
      <View style={[styles.root, { backgroundColor: c.bg }]}>
        {/* Fixed header above map */}
        <View style={{ paddingHorizontal: 16, marginBottom: 8, marginTop: 8 }}>
          <View style={styles.searchHeader}>
            <Text style={[styles.muted, { color: c.textMuted, fontWeight: '700' }]}>Search by map</Text>
            <Pressable
              onPress={() => void resetSelectionToButtons()}
              style={[styles.smallBtn, { backgroundColor: c.cardBg, borderColor: c.inputBorder }]}
            >
              <Text style={[styles.smallBtnText, { color: c.text }]}>Back to options</Text>
            </Pressable>
          </View>
          <View style={{ marginTop: 8 }}>
            <Text style={[styles.pickerLabel, { color: c.textMuted60, fontSize: 10 }]}>Specialty</Text>
            <CompactSelect
              value={specialtyFilter}
              options={SPECIALTY_FILTER_OPTIONS}
              onValueChange={(v) => setSpecialtyFilter(v as SpecialtyFilterValue)}
              c={c}
              theme={theme}
            />
          </View>
        </View>

        <View style={{ flex: 1 }}>
          <HospitalMap
            hospitals={mapHospitalsForRouting}
            getMarkerColor={getMapColor}
            userLocation={userLocation}
            onHospitalSelect={(h) => {
              const hid = h.hospitalId
              if (!hid) return
              if (Platform.OS === 'ios') setRoutingMapSelectedHospitalId(hid)
              void fetchMapTravelTimes(hid)
            }}
            onMapPress={() => {
              setMapTravelResults([])
              if (Platform.OS === 'ios') setRoutingMapSelectedHospitalId(null)
            }}
            onMapReady={() => setMapReady(true)}
            theme={theme}
            fullScreen={Platform.OS === 'ios'}
            renderIosAnchoredCallout={
              Platform.OS === 'ios' && mapTravelResults.length === 0 ? stableIosRoutingCallout : undefined
            }
            anchoredCalloutSurfaceColor={c.cardBg}
            selectedHospitalKey={routingMapSelectedHospitalId}
            iosCalloutContentKey={iosRoutingCalloutContentKey}
            iosCalloutOffsetFixed={Platform.OS === 'ios' ? { x: 14, y: -8 } : undefined}
            iosAnchoredCalloutOffsetExtra={
              Platform.OS === 'ios' ? { x: 14, y: 32 } : undefined
            }
          />
        </View>

        {/* Floating card (Android + iOS): reliable actions; iOS hides anchored callout while results shown. */}
        {mapTravelResults.length > 0 && (
        <View style={{
          position: 'absolute',
          top: insets.top + 60,
          left: 16,
          right: 16,
          zIndex: 10,
        }}>
          {mapTravelResults.map((r) => {
              const h = hospitals.find((x) => x.id === r.hospitalId)
              if (!h) return null
              const sk = selectedOption?.specialtyKey
              const div = diversionForHospitalAndSpecialty(h, sk)
              const levelLabel = sk ? specialtyLevelLabel(h, sk) : null
              const diversionLabel = levelLabel ? `${levelLabel} ${div.label}` : div.label
              const showDiversionStatus = selectedOption?.showDiversionStatus ?? true
              return (
                <HospitalOffloadCard
                  key={h.id}
                  name={h.name}
                  offloadMinutes={r.offloadMinutes}
                  travelMinutes={r.travelMinutes}
                  ambulancesEnRoute={h.enRouteNum ?? 0}
                  ambulancesAtHospital={h.atHospitalNum ?? 0}
                  diversionLabel={diversionLabel}
                  diversionBadgeBg={div.bg}
                  diversionTextColor={div.fg}
                  badgeBorderColor={getMapColor({
                    id: 0,
                    name: h.name,
                    lat: h.lat,
                    long: h.long,
                    radiusMeters: h.geofenceRadiusMeters ?? 200,
                    offloadMinutes: r.offloadMinutes,
                    travelMinutes: r.travelMinutes,
                    inboundAmbulances: h.enRouteNum ?? 0,
                  })}
                  badgeTextColor={numberColor}
                  onOpenMaps={() => void handleGetDirectionsForHospital(h.id)}
                  onCall={h.phone ? () => callHospital(h.phone) : undefined}
                  showDiversionStatus={false}
                  specialties={h.specialties}
                />
              )
            })}
          </View>
        )}
      </View>
    )
  }

  if (isHydrating) {
    return (
      <View style={[styles.root, { backgroundColor: c.bg }]}>
        <View style={styles.fullPageLoadingWrap}>
          <ActivityIndicator size="large" color={ems.red} />
          <Text style={[styles.fullPageLoadingTitle, { color: c.text, marginTop: 16 }]}>routER</Text>
          <Text style={[styles.muted, { color: c.textMuted }]}>Resuming session...</Text>
        </View>
      </View>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void pullToRefreshRouting()}
            tintColor={ems.red}
            colors={[ems.red]}
            enabled={!isTouchingSearchList}
          />
        }
      >
        {!onShift ? (
          <View style={styles.startWrap}>
            <Pressable
              onPress={openStartShiftModal}
              disabled={shiftLoading}
              style={({ pressed }) => [
                styles.startShift,
                { backgroundColor: c.greenBtn },
                (pressed || shiftLoading) && { opacity: 0.9 },
              ]}
            >
              {shiftLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.startShiftText}>Start shift</Text>}
            </Pressable>
            <Text style={[styles.shiftFootnote, { color: c.textMuted }]}>
              Location runs while a shift is active. If you force-quit the app on iOS, tracking may stop until you open routER again.
            </Text>
            {shiftError ? <Text style={[styles.shiftError, { color: ems.red }]}>{shiftError}</Text> : null}
          </View>
        ) : (
          <>
            {routingPhaseLabel && view !== 'activeRoute' ? (
              <View style={[styles.phaseBanner, { backgroundColor: c.cardBg, borderColor: c.cardBorder }]}>
                <Text style={[styles.phaseBannerText, { color: c.text }]}>{routingPhaseLabel}</Text>
              </View>
            ) : null}
            {routeError ? (
              <Text style={[styles.shiftError, { color: ems.red, marginBottom: 8 }]}>{routeError}</Text>
            ) : null}
            {view === 'activeRoute' ? (
              <View style={[styles.activeRouteWrap, { backgroundColor: c.cardBg, borderColor: c.cardBorder }]}>
                <Text style={[styles.activeRouteTitle, { color: c.text }]}>
                  {showDropoffComplete
                    ? 'Route complete'
                    : arrivalRecorded
                      ? 'At hospital'
                      : 'Routing in progress'}
                </Text>
                <Text style={[styles.muted, { color: c.textMuted, textAlign: 'center' }]}>
                  {showDropoffComplete
                    ? 'Patient drop-off recorded. Returning to route selections...'
                    : arrivalRecorded
                      ? 'Arrival detected. Confirm once patient handoff is complete.'
                      : 'Route is active. Telemetry and geofence checks are running in the background.'}
                </Text>

                <View style={[styles.progressTrack, { backgroundColor: c.inputBg, borderColor: c.cardBorder }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${activeRouteProgress}%`,
                        backgroundColor: showDropoffComplete ? '#16a34a' : ems.red,
                      },
                    ]}
                  >
                    <Animated.View
                      style={[
                        styles.progressStripeBand,
                        { transform: [{ translateX: progressStripeTranslateX }] },
                      ]}
                    >
                      {Array.from({ length: 20 }).map((_, idx) => (
                        <View key={`stripe-${idx}`} style={styles.progressStripe} />
                      ))}
                    </Animated.View>
                  </View>
                </View>
                <Text style={[styles.progressText, { color: c.textMuted }]}>
                  {activeRouteStatusText}
                </Text>

                <View style={styles.activeRouteButtons}>
                  <Pressable
                    onPress={() => void exitFromActiveRouteToSuggestions()}
                    disabled={showDropoffComplete || isDroppingOff}
                    style={({ pressed }) => [
                      styles.activeRouteBtnSecondary,
                      {
                        borderColor: c.inputBorder,
                        backgroundColor: c.inputBg,
                        opacity: showDropoffComplete || isDroppingOff ? 0.55 : 1,
                      },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={[styles.activeRouteBtnSecondaryText, { color: c.text }]}>
                      Back to selections
                    </Text>
                  </Pressable>
                  {arrivalRecorded ? (
                    <Pressable
                      onPress={() => void handleDroppedOffPatient()}
                      disabled={isDroppingOff || showDropoffComplete}
                      style={({ pressed }) => [
                        styles.activeRouteBtnPrimary,
                        { backgroundColor: ems.red },
                        (pressed || isDroppingOff) && { opacity: 0.85 },
                      ]}
                    >
                      {isDroppingOff ? (
                        <ActivityIndicator color="#fff" />
                      ) : (
                        <Text style={styles.activeRouteBtnPrimaryText}>Dropped off patient</Text>
                      )}
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : isLoadingRoutes ? (
              <View style={styles.fullPageLoadingWrap}>
                <Text style={[styles.fullPageLoadingTitle, { color: c.text }]}>Calculating best routes...</Text>
                <Text style={[styles.muted, { color: c.textMuted }]}>Please wait while we rank hospital options.</Text>
                {[1, 2, 3].map((i) => (
                  <View key={i} style={[styles.skeleton, { backgroundColor: c.cardBg, borderColor: c.cardBorder, width: '100%', maxWidth: 560 }]}>
                    <View style={[styles.skLine, { width: '50%', backgroundColor: c.pillBg }]} />
                    <View style={[styles.skLine, { width: '33%', backgroundColor: c.pillBg }]} />
                    <View style={[styles.skLine, { width: '25%', backgroundColor: c.pillBg }]} />
                  </View>
                ))}
                <Pressable
                  onPress={cancelCalculating}
                  style={({ pressed }) => [
                    styles.cancelBtn,
                    { backgroundColor: c.cardBg, borderColor: c.inputBorder },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text style={[styles.cancelBtnText, { color: c.text }]}>Cancel</Text>
                </Pressable>
              </View>
            ) : view === 'buttons' && (
              <>
                <View style={styles.section}>
                  <Text style={[styles.h2, { color: c.text }]}>Generic search options</Text>
                  <View style={styles.grid}>
                    {ROUTING_BUTTON_OPTIONS.generic.map((opt) => (
                      <Pressable key={opt.id} onPress={() => onPressButtonOption(opt)} style={({ pressed }) => [issueBtnStyle, pressed && { opacity: 0.85 }]}>
                        <Text style={[styles.issueLabel, { color: c.text }]}>{opt.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={styles.section}>
                  <Text style={[styles.h2, { color: c.text, marginTop: 20 }]}>Select specialty required</Text>
                  <View style={styles.grid}>
                    {ROUTING_BUTTON_OPTIONS.specialty.map((opt) => (
                      <Pressable key={opt.id} onPress={() => onPressButtonOption(opt)} style={({ pressed }) => [issueBtnStyle, pressed && { opacity: 0.85 }]}>
                        <Text style={[styles.issueLabel, { color: c.text }]}>{opt.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </>
            )}
            {!isLoadingRoutes && view === 'search' && (
              <View style={styles.section}>
                <View style={styles.searchHeader}>
                  <Text style={[styles.muted, { color: c.textMuted }]}>Search hospitals</Text>
                  <Pressable
                    onPress={() => void resetSelectionToButtons()}
                    style={[styles.smallBtn, { backgroundColor: c.cardBg, borderColor: c.inputBorder }]}
                  >
                    <Text style={[styles.smallBtnText, { color: c.text }]}>Back to options</Text>
                  </Pressable>
                </View>
                <TextInput
                  value={searchQuery}
                  onChangeText={(t) => {
                    setSearchQuery(t)
                  }}
                  placeholder="Type a hospital name…"
                  placeholderTextColor={c.textPlaceholder}
                  style={[styles.input, { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.text }]}
                />
                {isSearchListVisible && (
                  <ScrollView
                    style={[styles.searchList, { borderColor: c.cardBorder, backgroundColor: c.cardBg }]}
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    onTouchStart={() => setIsTouchingSearchList(true)}
                    onTouchEnd={() => setIsTouchingSearchList(false)}
                    onTouchCancel={() => setIsTouchingSearchList(false)}
                    onScrollEndDrag={() => setIsTouchingSearchList(false)}
                    onMomentumScrollEnd={() => setIsTouchingSearchList(false)}
                  >
                    {filteredHospitals.map((h) => (
                      <Pressable
                        key={h.id}
                        onPress={() => {
                          const newIds = [h.id, ...new Set(searchSelectedHospitalIds)]
                          setSearchSelectedHospitalIds(newIds)
                          void fetchSearchResultsTravelTimes(newIds)
                          setSearchQuery('')
                        }}
                        style={({ pressed }) => [styles.searchRow, pressed && { backgroundColor: c.pillBg }]}
                      >
                        <Text style={[styles.searchRowText, { color: c.text }]}>{h.name}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
                {searchSelectedHospitalIds.length > 0 && (
                  <View style={styles.selectedHospitalsRow}>
                    {searchSelectedHospitalIds.map((id) => {
                      const selected = hospitals.find((x) => x.id === id)
                      if (!selected) return null
                      return (
                        <View key={id} style={[styles.selectedChip, { backgroundColor: c.pillBg, borderColor: c.pillBorder }]}>
                          <Text style={[styles.selectedChipText, { color: c.text }]} numberOfLines={1}>
                            {selected.name}
                          </Text>
                          <Pressable
                            onPress={() => {
                              const newIds = searchSelectedHospitalIds.filter((x) => x !== id)
                              setSearchSelectedHospitalIds(newIds)
                              void fetchSearchResultsTravelTimes(newIds)
                            }}
                            hitSlop={8}
                            style={styles.selectedChipRemove}
                          >
                            <Text style={[styles.selectedChipRemoveText, { color: c.textMuted }]}>x</Text>
                          </Pressable>
                        </View>
                      )
                    })}
                  </View>
                )}

                {searchSelectedHospitalIds.map((id) => {
                  const h = hospitals.find((x) => x.id === id)
                  if (!h) return null
                  const searchResult = searchResults.find((r) => r.hospitalId === id)
                  const travelMinutes = searchResult?.travelMinutes ?? 0
                  const showDiversionStatus = selectedOption?.showDiversionStatus ?? true
                  const sk = selectedOption?.specialtyKey
                  const div = diversionForHospitalAndSpecialty(h, sk)
                  const levelLabel = sk ? specialtyLevelLabel(h, sk) : null
                  const diversionLabel = levelLabel ? `${levelLabel} ${div.label}` : div.label
                  return (
                    <HospitalOffloadCard
                      key={h.id}
                      name={h.name}
                      offloadMinutes={h.offloadMinutes}
                      travelMinutes={travelMinutes}
                      ambulancesEnRoute={h.enRouteNum ?? 0}
                      ambulancesAtHospital={h.atHospitalNum ?? 0}
                      diversionLabel={diversionLabel}
                      diversionBadgeBg={div.bg}
                      diversionTextColor={div.fg}
                      badgeBorderColor={getSearchColor(h.offloadMinutes + travelMinutes)}
                      badgeTextColor={numberColor}
                      onOpenMaps={() => void handleGetDirectionsForHospital(h.id)}
                      onCall={h.phone ? () => callHospital(h.phone) : undefined}
                      showDiversionStatus={showDiversionStatus}
                      specialties={h.specialties}
                    />
                  )
                })}
              </View>
            )}

            {!isLoadingRoutes && view === 'ranking' && (
              <View style={styles.section}>
                <View style={styles.resultsHeader}>
                  <Text style={[styles.h2, { color: c.text, flex: 1 }]}>{rankingTitle}</Text>
                  <Pressable
                    onPress={() => void resetSelectionToButtons()}
                    style={[styles.smallBtn, { backgroundColor: c.cardBg, borderColor: c.inputBorder }]}
                  >
                    <Text style={[styles.smallBtnText, { color: c.text }]}>Back to options</Text>
                  </Pressable>
                </View>

                {rankingResults.length === 0 ? (
                  <Text style={[styles.muted, { color: c.textMuted }]}>No hospitals match this selection.</Text>
                ) : (
                  rankingResults.map((r) => {
                    const h = hospitals.find((x) => x.id === r.hospitalId)
                    if (!h) return null
                    const sk = selectedOption?.specialtyKey
                    const div = diversionForHospitalAndSpecialty(h, sk)
                    const levelLabel = sk ? specialtyLevelLabel(h, sk) : null
                    const diversionLabel = levelLabel ? `${levelLabel} ${div.label}` : div.label
                    const showDiversionStatus = selectedOption?.showDiversionStatus ?? true
                    return (
                      <HospitalOffloadCard
                        key={h.id}
                        name={h.name}
                        offloadMinutes={r.offloadMinutes}
                        travelMinutes={r.travelMinutes}
                        ambulancesEnRoute={h.enRouteNum ?? 0}
                        ambulancesAtHospital={h.atHospitalNum ?? 0}
                        diversionLabel={diversionLabel}
                        diversionBadgeBg={div.bg}
                        diversionTextColor={div.fg}
                        badgeBorderColor={getRankingColor(r.offloadMinutes + r.travelMinutes)}
                        badgeTextColor={numberColor}
                        onOpenMaps={() => void handleGetDirectionsForHospital(h.id)}
                        onCall={h.phone ? () => callHospital(h.phone) : undefined}
                        prefixBadge={<Text style={[styles.rankBadge, { color: ems.red }]}>#{r.rank}</Text>}
                        showDiversionStatus={showDiversionStatus}
                        specialties={selectedOption?.queryMode !== 'specialty' ? h.specialties : undefined}
                      />
                    )
                  })
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {onShift && view === 'buttons' && (
        <View style={[styles.stopShiftWrap, { bottom: spacing.tabBarHeight + Math.max(insets.bottom, 8) + 8 }]} pointerEvents="box-none">
          <Pressable onPress={() => setShowStopConfirm(true)} style={({ pressed }) => [styles.stopShiftBtn, { backgroundColor: ems.red }, pressed && { opacity: 0.9 }]}>
            <Text style={styles.stopShiftText}>Stop shift</Text>
          </Pressable>
        </View>
      )}

      <Modal visible={showStopConfirm} transparent animationType="fade">
        <Pressable style={[styles.modalOverlay, { backgroundColor: c.modalOverlay }]} onPress={() => setShowStopConfirm(false)}>
          <View style={[styles.modalCard, { backgroundColor: theme === 'dark' ? ems.navy : c.white, borderColor: theme === 'dark' ? 'rgba(255,255,255,0.2)' : c.gray300 }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.modalTitle, { color: c.text }]}>Stop shift?</Text>
            <Text style={[styles.modalBody, { color: c.textMuted }]}>This will clear your current options and reset routing for this driver.</Text>
            <View style={styles.modalActions}>
              <Pressable onPress={() => setShowStopConfirm(false)} style={[styles.modalBtn, { backgroundColor: theme === 'dark' ? c.cardBg : c.gray100, borderColor: c.inputBorder }]}>
                <Text style={{ color: c.text, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (shiftId) {
                    await authFetch(`/shifts/${shiftId}`, { method: 'PUT', body: JSON.stringify({}) }).catch(() => {})
                  }
                  await stopShiftLocationTracking()
                  await cancelAllScheduledNotifications()
                  await dismissAllPresentedNotifications()
                  await clearShiftSession()
                  await clearAllShiftRelatedStorage()
                  hasBackgroundRef.current = false
                  bgReminderSentRef.current = false
                  fgOnlyNoticeSentRef.current = false
                  await notifyShiftTrackingEnded()
                  setOnShift(false)
                  setShiftId(null)
                  setShowStopConfirm(false)
                  setView('buttons')
                  setSelectedOption(null)
                  setSelectedLevels([])
                  setRankingResults([])
                  setSearchQuery('')
                  setSearchSelectedHospitalIds([])
                  setSearchResults([])
                  setRouteId(null)
                  setNavigatingToHospitalId(null)
                  setArrivalRecorded(false)
                  setDroppedOffRecorded(false)
                  setRouteError('')
                }}
                style={[styles.modalBtn, { backgroundColor: ems.red, borderColor: ems.red }]}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>Yes, stop shift</Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={showLevelPicker} transparent animationType="fade">
        <Pressable style={[styles.modalOverlay, { backgroundColor: c.modalOverlay }]} onPress={() => setShowLevelPicker(false)}>
          <View style={[styles.modalCard, { backgroundColor: theme === 'dark' ? ems.navy : c.white, borderColor: theme === 'dark' ? 'rgba(255,255,255,0.2)' : c.gray300 }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.modalTitle, { color: c.text }]}>Select levels</Text>
            <Text style={[styles.modalBody, { color: c.textMuted }]}>All levels are selected by default. Uncheck any levels you want excluded.</Text>

            <View style={[styles.modalActions, { justifyContent: 'space-between' }]}>
              <Pressable
                onPress={() => setSelectedLevels(levelOptions)}
                style={[styles.modalBtn, { backgroundColor: theme === 'dark' ? c.cardBg : c.gray100, borderColor: c.inputBorder }]}
              >
                <Text style={{ color: c.text, fontWeight: '600' }}>Select all</Text>
              </Pressable>
              <Pressable
                onPress={() => setSelectedLevels([])}
                style={[styles.modalBtn, { backgroundColor: theme === 'dark' ? c.cardBg : c.gray100, borderColor: c.inputBorder }]}
              >
                <Text style={{ color: c.text, fontWeight: '600' }}>Clear all</Text>
              </Pressable>
            </View>

            <View style={{ gap: 8 }}>
              {levelOptions.map((level) => {
                const checked = selectedLevels.includes(level)
                return (
                  <Pressable
                    key={level}
                    onPress={() =>
                      setSelectedLevels((prev) => (checked ? prev.filter((v) => v !== level) : [...prev, level]))
                    }
                    style={[
                      styles.modalBtn,
                      {
                        backgroundColor: checked ? 'rgba(196,30,58,0.15)' : theme === 'dark' ? c.cardBg : c.gray100,
                        borderColor: checked ? ems.red : c.inputBorder,
                      },
                    ]}
                  >
                    <Text style={{ color: c.text, fontWeight: '600' }}>{checked ? '☑' : '☐'} {level}</Text>
                  </Pressable>
                )
              })}
            </View>

            <View style={[styles.modalActions, { marginTop: 12 }]}>
              <Pressable
                onPress={() => setShowLevelPicker(false)}
                style={[styles.modalBtn, { backgroundColor: theme === 'dark' ? c.cardBg : c.gray100, borderColor: c.inputBorder }]}
              >
                <Text style={{ color: c.text, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setShowLevelPicker(false)
                  if (selectedOption) void runQuery(selectedOption, selectedLevels)
                }}
                style={[styles.modalBtn, { backgroundColor: ems.red, borderColor: ems.red }]}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>Apply</Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={showVehicleModal} transparent animationType="fade">
        <Pressable style={[styles.modalOverlay, { backgroundColor: c.modalOverlay }]} onPress={() => !shiftLoading && setShowVehicleModal(false)}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme === 'dark' ? ems.navy : c.white,
                borderColor: theme === 'dark' ? 'rgba(255,255,255,0.2)' : c.gray300,
              },
            ]}
            onStartShouldSetResponder={() => true}
          >
            <Text style={[styles.modalTitle, { color: c.text }]}>Vehicle unit identifier</Text>
            <Text style={[styles.modalBody, { color: c.textMuted }]}>
              Enter your ambulance or unit number. This is sent when the shift starts.
            </Text>
            <TextInput
              value={vehicleUnitInput}
              onChangeText={setVehicleUnitInput}
              placeholder="e.g. 42, MED-12"
              placeholderTextColor={c.textPlaceholder}
              autoCapitalize="characters"
              editable={!shiftLoading}
              style={[styles.input, { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.text, marginBottom: 12 }]}
            />
            {shiftError ? <Text style={[styles.shiftError, { color: ems.red, marginBottom: 8 }]}>{shiftError}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => !shiftLoading && setShowVehicleModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme === 'dark' ? c.cardBg : c.gray100, borderColor: c.inputBorder }]}
              >
                <Text style={{ color: c.text, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void confirmStartShift()}
                disabled={shiftLoading}
                style={[styles.modalBtn, { backgroundColor: ems.red, borderColor: ems.red }, shiftLoading && { opacity: 0.85 }]}
              >
                {shiftLoading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Start shift</Text>
                )}
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    padding: 16,
    minHeight: 400,
  },
  startWrap: {
    flex: 1,
    minHeight: 360,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  startShift: {
    width: '100%',
    maxWidth: 360,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  startShiftText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  shiftError: {
    fontSize: 14,
    marginTop: 12,
    textAlign: 'center',
  },
  shiftFootnote: {
    fontSize: 12,
    marginTop: 16,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 360,
  },
  phaseBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 12,
  },
  phaseBannerText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  pickerLabel: {
    fontSize: 10,
    marginBottom: 2,
  },
  fullPageLoadingWrap: {
    minHeight: 420,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  fullPageLoadingTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  activeRouteWrap: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  activeRouteTitle: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  activeRouteHospitalName: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 26,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  progressStripeBand: {
    position: 'absolute',
    left: -48,
    right: -48,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressStripe: {
    width: 10,
    height: 30,
    backgroundColor: 'rgba(255,255,255,0.34)',
    transform: [{ rotate: '28deg' }],
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  activeRouteButtons: {
    gap: 10,
    marginTop: 6,
  },
  activeRouteBtnSecondary: {
    width: '100%',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  activeRouteBtnSecondaryText: {
    fontSize: 14,
    fontWeight: '600',
  },
  activeRouteBtnPrimary: {
    width: '100%',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  activeRouteBtnPrimaryText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  section: {
    gap: 12,
    marginBottom: 20,
  },
  h2: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  issueBtn: {
    width: '48%',
    flexGrow: 1,
    minWidth: '45%',
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
    justifyContent: 'center',
  },
  issueLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  muted: {
    fontSize: 14,
  },
  skeleton: {
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  skLine: {
    height: 12,
    borderRadius: 4,
  },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  smallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  cancelBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 16,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  input: {
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 16,
  },
  searchList: {
    maxHeight: 220,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  selectedHospitalsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  selectedChipText: {
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 220,
  },
  selectedChipRemove: {
    marginLeft: 6,
    minWidth: 20,
    minHeight: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedChipRemoveText: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 14,
  },
  searchRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchRowText: {
    fontSize: 14,
    fontWeight: '600',
  },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 8,
  },
  rankBadge: {
    fontWeight: '700',
    fontSize: 18,
    lineHeight: 22,
  },
  dropBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  dropBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  stopShiftWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  stopShiftBtn: {
    width: '100%',
    maxWidth: 400,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  stopShiftText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    borderRadius: 16,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 400,
    alignSelf: 'center',
    width: '100%',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  modalBody: {
    fontSize: 14,
    marginBottom: 16,
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  modalBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  toast: {
    maxWidth: 360,
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toastText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
})
