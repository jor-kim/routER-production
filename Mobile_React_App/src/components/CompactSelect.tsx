import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useState } from 'react'
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ems, type ThemeColors, type ThemeName } from '../theme/colors'

export type CompactSelectOption = { label: string; value: string }

type Props = {
  value: string
  options: CompactSelectOption[]
  onValueChange: (value: string) => void
  c: ThemeColors
  theme: ThemeName
}

/** Replaces native Picker: predictable size, full control over text contrast (fixes Android Material grey-on-grey). */
export function CompactSelect({ value, options, onValueChange, c, theme }: Props) {
  const [open, setOpen] = useState(false)
  const insets = useSafeAreaInsets()
  const selected = options.find((o) => o.value === value)
  const display = selected?.label ?? value
  const fg = theme === 'dark' ? '#f8fafc' : '#0f172a'

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.trigger,
          {
            backgroundColor: c.pickerBg,
            borderColor: c.pickerBorder,
            opacity: pressed ? 0.92 : 1,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={display}
      >
        <Text style={[styles.triggerText, { color: fg }]} numberOfLines={1}>
          {display}
        </Text>
        <MaterialIcons name="keyboard-arrow-down" size={22} color={fg} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={[styles.overlay, { backgroundColor: c.modalOverlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.sheet,
              {
                // Dark `pickerBg` / `cardBg` are translucent; the sheet must be opaque.
                backgroundColor: theme === 'dark' ? c.headerBg : c.cardBg,
                borderColor: c.cardBorder,
                marginBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              style={styles.sheetScroll}
            >
              {options.map((opt, index) => {
                const isSelected = opt.value === value
                const isLast = index === options.length - 1
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      onValueChange(opt.value)
                      setOpen(false)
                    }}
                    style={({ pressed }) => [
                      styles.optionRow,
                      !isLast && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: c.cardBorder,
                      },
                      isSelected && {
                        backgroundColor:
                          theme === 'dark'
                            ? 'rgba(196,30,58,0.32)'
                            : 'rgba(196,30,58,0.14)',
                      },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={[styles.optionText, { color: fg }]}>{opt.label}</Text>
                    {isSelected ? (
                      <MaterialIcons name="check" size={20} color={ems.red} />
                    ) : (
                      <View style={{ width: 20 }} />
                    )}
                  </Pressable>
                )
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
  },
  triggerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
  },
  sheet: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    maxHeight: '55%',
    overflow: 'hidden',
  },
  sheetScroll: {
    maxHeight: 320,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  optionText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    paddingRight: 8,
  },
})
