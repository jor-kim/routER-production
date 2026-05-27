import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '../context/ThemeContext'
import { ems, getThemeColors } from '../theme/colors'
import { SPECIALTY_LABELS, orderedSpecialtyKeysPresent } from '../data/specialtyLabels'
import type { HospitalSpecialty } from '../types'

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  const valid = /^[0-9a-fA-F]{6}$/.test(clean)
  if (!valid) return hex
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

function diversionChipStyle(status: string): { bg: string; fg: string } {
  const s = status.toLowerCase()
  if (s === 'open') return { bg: 'rgba(34,197,94,0.8)', fg: '#fff' }
  if (s === 'divert') return { bg: 'rgba(245,158,11,0.8)', fg: '#000' }
  if (s === 'closed') return { bg: 'rgba(220,38,38,0.8)', fg: '#fff' }
  return { bg: 'rgba(100,116,139,0.75)', fg: '#fff' }
}

interface HospitalOffloadCardProps {
  name: string
  offloadMinutes: number
  travelMinutes?: number
  ambulancesEnRoute: number
  ambulancesAtHospital: number
  diversionLabel: string
  diversionBadgeBg: string
  diversionTextColor: string
  badgeBorderColor: string
  badgeTextColor: string
  onOpenMaps: () => void
  onCall?: () => void
  footerSlot?: ReactNode
  prefixBadge?: ReactNode
  showBottomSection?: boolean
  showDiversionStatus?: boolean
  specialties?: HospitalSpecialty[]
  /** Tighter layout for iOS map callout so the bubble stays above the pin. */
  compactInCallout?: boolean
}

export function HospitalOffloadCard({
  name,
  offloadMinutes,
  travelMinutes,
  ambulancesEnRoute,
  ambulancesAtHospital,
  diversionLabel,
  diversionBadgeBg,
  diversionTextColor,
  badgeBorderColor,
  badgeTextColor,
  onOpenMaps,
  onCall,
  footerSlot,
  prefixBadge,
  showBottomSection = true,
  showDiversionStatus = true,
  specialties,
  compactInCallout = false,
}: HospitalOffloadCardProps) {
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const totalMinutes =
    typeof travelMinutes === 'number' ? offloadMinutes + travelMinutes : offloadMinutes

  const orderedKeys = orderedSpecialtyKeysPresent(specialties)
  const byKey = new Map((specialties ?? []).map((s) => [s.key, s]))

  return (
    <View
      style={[
        styles.card,
        compactInCallout && styles.cardCompactCallout,
        { backgroundColor: c.cardBg, borderColor: c.cardBorder },
      ]}
    >
      <View style={[styles.top, compactInCallout && styles.topCompactCallout]}>
        <View style={styles.row1}>
          <View style={styles.nameCol}>
            <View style={styles.nameRow}>
              {prefixBadge}
              <Text
                style={[styles.name, compactInCallout && styles.nameCompactCallout, { color: c.text }]}
              >
                {name}
              </Text>
            </View>
          </View>
          <View style={styles.totalCol}>
            <View
              style={[
                styles.totalBadge,
                compactInCallout && styles.totalBadgeCompactCallout,
                {
                  borderColor: badgeBorderColor,
                  backgroundColor: hexToRgba(badgeBorderColor, theme === 'dark' ? 0.28 : 0.16),
                },
              ]}
            >
              <Text
                style={[
                  styles.totalNum,
                  compactInCallout && styles.totalNumCompactCallout,
                  { color: badgeTextColor },
                ]}
              >
                {totalMinutes}
              </Text>
            </View>
            <Text
              style={[
                styles.totalLabel,
                compactInCallout && styles.totalLabelCompactCallout,
                { color: theme === 'dark' ? 'rgba(255,255,255,0.65)' : c.gray600 },
              ]}
            >
              TOTAL MINUTES
            </Text>
          </View>
        </View>

        <View style={[styles.row2, compactInCallout && styles.row2CompactCallout]}>
          <View style={styles.pillRow}>
            <View style={[styles.pill, { backgroundColor: c.pillBg, borderColor: c.pillBorder }]}>
              <Text style={[styles.pillText, { color: c.text }]}>
                <Text style={styles.bold}>{ambulancesEnRoute}</Text> en route
              </Text>
            </View>
            <View style={[styles.pill, { backgroundColor: c.pillBg, borderColor: c.pillBorder }]}>
              <Text style={[styles.pillText, { color: c.text }]}>
                <Text style={styles.bold}>{ambulancesAtHospital}</Text> at hospital
              </Text>
            </View>
          </View>
          <View style={styles.offloadTravelRow}>
            <View style={[styles.pill, { backgroundColor: c.pillBg, borderColor: 'rgba(255,255,255,0.25)' }]}>
              <Text style={[styles.pillText, { color: c.text }]}>
                <Text style={styles.bold}>{offloadMinutes}</Text> min offload
              </Text>
            </View>
            {typeof travelMinutes === 'number' && (
              <View style={[styles.pill, { backgroundColor: c.pillBg, borderColor: 'rgba(255,255,255,0.25)' }]}>
                <Text style={[styles.pillText, { color: c.text }]}>
                  <Text style={styles.bold}>{travelMinutes}</Text> min travel
                </Text>
              </View>
            )}
          </View>
        </View>

        {footerSlot ? <View>{footerSlot}</View> : null}
      </View>

      {showBottomSection !== false && (
        <View
          style={[
            styles.bottom,
            compactInCallout && styles.bottomCompactCallout,
            {
              backgroundColor: theme === 'dark' ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.06)',
              borderTopColor: c.cardBorder,
            },
          ]}
        >
          <View style={styles.bottomLeft}>
            {orderedKeys.length > 0 ? (
              <View style={styles.chipRow}>
                {orderedKeys.map((key) => {
                  const row = byKey.get(key)
                  const status = row?.diversionStatus ?? 'open'
                  const chip = diversionChipStyle(status)
                  const base = SPECIALTY_LABELS[key]
                  const label = row?.level?.trim() ? `${base} ${row.level}` : base
                  return (
                    <View key={key} style={[styles.chip, { backgroundColor: chip.bg }]}>
                      <Text style={[styles.chipText, { color: chip.fg }]}>
                        {label}
                      </Text>
                    </View>
                  )
                })}
              </View>
            ) : showDiversionStatus ? (
              <View style={[styles.divertPill, { backgroundColor: diversionBadgeBg }]}>
                <Text style={[styles.divertText, { color: diversionTextColor }]}>{diversionLabel}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.actions}>
            {onCall ? (
              <Pressable
                onPress={onCall}
                hitSlop={8}
                style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
                accessibilityLabel="Call hospital"
              >
                <MaterialIcons name="phone-in-talk" size={22} color={ems.red} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={onOpenMaps}
              style={({ pressed }) => [
                styles.dirBtn,
                { borderColor: ems.red },
                pressed && { opacity: 0.85 },
              ]}
            >
              <MaterialIcons name="directions" size={16} color={ems.red} />
              <Text style={styles.dirBtnText}>Get directions</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    marginBottom: 12,
  },
  cardCompactCallout: {
    marginBottom: 0,
    borderRadius: 14,
  },
  top: {
    padding: 16,
    paddingBottom: 12,
    gap: 16,
  },
  topCompactCallout: {
    padding: 10,
    paddingBottom: 8,
    gap: 8,
  },
  nameCompactCallout: {
    fontSize: 14,
  },
  totalBadgeCompactCallout: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  totalNumCompactCallout: {
    fontSize: 22,
  },
  totalLabelCompactCallout: {
    fontSize: 10,
  },
  row2CompactCallout: {
    gap: 8,
  },
  bottomCompactCallout: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  row1: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
  },
  nameCol: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexWrap: 'wrap',
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  totalCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  totalBadge: {
    minWidth: 52,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 2,
  },
  totalNum: {
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  row2: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 12,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    flexShrink: 1,
  },
  offloadTravelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginLeft: 'auto',
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: {
    fontSize: 11,
  },
  bold: {
    fontWeight: '700',
  },
  tagSection: {
    marginTop: 0,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  bottomLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  divertPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  divertText: {
    fontSize: 10,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dirBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  dirBtnText: {
    color: ems.red,
    fontWeight: '600',
    fontSize: 11,
  },
})
