import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from '../context/ThemeContext'
import { SPECIALTY_LABELS, orderedSpecialtyKeysPresent } from '../data/specialtyLabels'
import type { HospitalSpecialty } from '../types'
import { getThemeColors } from '../theme/colors'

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

interface OffloadTimesHospitalCardProps {
  name: string
  lat: number
  long: number
  offloadMinutes: number
  ambulancesEnRoute: number
  ambulancesAtHospital: number
  badgeBorderColor: string
  badgeTextColor: string
  phone?: string
  specialties?: HospitalSpecialty[]
  footerSlot?: ReactNode
  surfaceColor?: string
  compactInCallout?: boolean
}

export function OffloadTimesHospitalCard({
  name,
  lat,
  long,
  offloadMinutes,
  ambulancesEnRoute,
  ambulancesAtHospital,
  badgeBorderColor,
  badgeTextColor,
  phone,
  specialties,
  footerSlot,
  surfaceColor,
  compactInCallout = false,
}: OffloadTimesHospitalCardProps) {
  const { theme } = useTheme()
  const c = getThemeColors(theme)

  const orderedKeys = orderedSpecialtyKeysPresent(specialties)
  const byKey = new Map((specialties ?? []).map((s) => [s.key, s]))

  return (
    <View
      style={[
        styles.card,
        compactInCallout && styles.cardNoMargin,
        { backgroundColor: surfaceColor ?? c.cardBg, borderColor: c.cardBorder },
      ]}
    >
      <View style={styles.inner}>
        <View style={styles.topRow}>
          <View style={styles.leftCol}>
            <Text style={[styles.name, { color: c.text }]}>{name}</Text>
            <View style={styles.pillRow}>
              <View style={[styles.pill, { backgroundColor: c.pillBg, borderColor: c.pillBorder }]}>
                <Text style={[styles.pillText, { color: c.text }]}>
                  <Text style={styles.pillBold}>{ambulancesEnRoute}</Text> en route
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: c.pillBg, borderColor: c.pillBorder }]}>
                <Text style={[styles.pillText, { color: c.text }]}>
                  <Text style={styles.pillBold}>{ambulancesAtHospital}</Text> at hospital
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.rightCol}>
            <View
              style={[
                styles.offloadBadge,
                {
                  borderColor: badgeBorderColor,
                  backgroundColor: hexToRgba(badgeBorderColor, theme === 'dark' ? 0.28 : 0.16),
                },
              ]}
            >
              <Text style={[styles.offloadNum, { color: badgeTextColor }]}>{offloadMinutes}</Text>
            </View>
            <Text
              numberOfLines={1}
              style={[styles.offloadLabel, { color: theme === 'dark' ? 'rgba(255,255,255,0.65)' : c.gray600 }]}
            >
              OFFLOAD TIME
            </Text>
          </View>
        </View>

        {/* Colored tags — same order and diversion colors as web WaitTimes. */}
        <View style={styles.tagSection}>
          <View style={styles.chipRow}>
            {orderedKeys.length === 0 ? (
              <View style={[styles.chip, styles.chipNoData, { backgroundColor: theme === 'dark' ? 'rgba(255,255,255,0.1)' : c.pillBg, borderColor: c.pillBorder }]}>
                <Text style={[styles.chipTextNoData, { color: theme === 'dark' ? 'rgba(255,255,255,0.7)' : c.textMuted }]}>
                  No specialty data
                </Text>
              </View>
            ) : (
              orderedKeys.map((key) => {
                const row = byKey.get(key)
                const status = row?.diversionStatus ?? 'open'
                const chip = diversionChipStyle(status)
                const base = SPECIALTY_LABELS[key]
                const label = row?.level?.trim() ? `${base} ${row.level}` : base
                return (
                  <View key={key} style={[styles.chip, { backgroundColor: chip.bg }]}>
                    <Text style={[styles.chipText, { color: chip.fg }]} numberOfLines={2}>
                      {label}
                    </Text>
                  </View>
                )
              })
            )}
          </View>
        </View>

        {footerSlot ? (
          <View style={styles.footer}>{footerSlot}</View>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  cardNoMargin: {
    marginBottom: 0,
  },
  inner: {
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
  },
  leftCol: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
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
  pillBold: {
    fontWeight: '700',
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  offloadBadge: {
    minWidth: 52,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
  },
  offloadNum: {
    fontSize: 28,
    fontWeight: '700',
  },
  offloadLabel: {
    fontSize: 11,
    letterSpacing: 0.5,
    fontWeight: '600',
    minWidth: 86,
    textAlign: 'right',
  },
  tagSection: {
    marginTop: 2,
  },
  footer: {
    marginTop: 4,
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
    maxWidth: '100%',
  },
  chipNoData: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  chipTextNoData: {
    fontSize: 10,
    fontWeight: '600',
  },
})
