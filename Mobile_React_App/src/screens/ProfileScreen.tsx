import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import type { AppStackParamList } from '../navigation/types'
import { ems, getThemeColors } from '../theme/colors'
import { spacing } from '../theme/spacing'

export function ProfileScreen() {
  const { user, logout } = useAuth()
  const { theme, themePreference, setThemePreference } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>()

  const bottomPad = spacing.tabBarHeight + Math.max(insets.bottom, 8) + 24

  const goPrivacy = () => {
    Linking.openURL('https://routerems.com/privacy').catch(() => {})
  }

  if (!user) return null

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: c.bg }]}
      contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.h1, { color: c.text }]}>Profile</Text>

      <View style={styles.form}>
        <Text style={[styles.label, { color: c.textMuted }]}>Name</Text>
        <TextInput
          value={user.name}
          editable={false}
          style={[
            styles.input,
            {
              backgroundColor: c.cardBg,
              borderColor: c.cardBorder,
              color: c.textMuted,
            },
          ]}
        />
        <Text style={[styles.label, { color: c.textMuted }]}>Email</Text>
        <TextInput
          value={user.email}
          editable={false}
          style={[
            styles.input,
            {
              backgroundColor: c.cardBg,
              borderColor: c.cardBorder,
              color: c.textMuted,
            },
          ]}
        />
      </View>

      <View style={[styles.card, { backgroundColor: c.cardBg, borderColor: c.cardBorder }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>Security</Text>
        <Pressable onPress={() => navigation.navigate('ChangePassword')} hitSlop={8}>
          <Text style={[styles.link, { color: ems.red }]}>Change password</Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: c.cardBg, borderColor: c.cardBorder }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>Legal</Text>
        <Pressable onPress={goPrivacy} hitSlop={8}>
          <Text style={[styles.link, { color: ems.red }]}>Privacy Policy</Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: c.cardBg, borderColor: c.cardBorder }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>Appearance</Text>
        <View style={styles.themeRow}>
          <Text style={[styles.labelInline, { color: c.textMuted }]}>Theme</Text>
          <View style={[styles.themeToggle, { backgroundColor: c.pillBg }]}>
            <Pressable
              onPress={() => setThemePreference('system')}
              style={[
                styles.themePill,
                themePreference === 'system' && { backgroundColor: c.white },
              ]}
            >
              <MaterialIcons name="settings-brightness" size={14} color={themePreference === 'system' ? c.gray900 : c.textMuted} />
              <Text
                style={[
                  styles.themePillText,
                  { color: themePreference === 'system' ? c.gray900 : c.textMuted },
                ]}
              >
                System
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setThemePreference('light')}
              style={[
                styles.themePill,
                themePreference === 'light' && { backgroundColor: c.white },
              ]}
            >
              <MaterialIcons name="light-mode" size={14} color={themePreference === 'light' ? c.gray900 : c.textMuted} />
              <Text
                style={[
                  styles.themePillText,
                  { color: themePreference === 'light' ? c.gray900 : c.textMuted },
                ]}
              >
                Light
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setThemePreference('dark')}
              style={[
                styles.themePill,
                themePreference === 'dark' && { backgroundColor: ems.red },
              ]}
            >
              <MaterialIcons name="dark-mode" size={14} color={themePreference === 'dark' ? '#fff' : c.textMuted} />
              <Text
                style={[
                  styles.themePillText,
                  { color: themePreference === 'dark' ? '#fff' : c.textMuted },
                ]}
              >
                Dark
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      <Pressable
        onPress={logout}
        style={({ pressed }) => [
          styles.outlineBtn,
          { borderColor: c.inputBorder },
          pressed && { opacity: 0.85 },
        ]}
      >
        <Text style={[styles.outlineBtnText, { color: c.text }]}>Log out</Text>
      </Pressable>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    padding: 16,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
  },
  h1: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 16,
  },
  form: {
    gap: 8,
    marginBottom: 24,
  },
  label: {
    fontSize: 14,
    marginBottom: 4,
  },
  input: {
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 16,
    marginBottom: 8,
  },
  primaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  saved: {
    fontSize: 14,
    marginTop: 4,
  },
  card: {
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  link: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  labelInline: {
    fontSize: 14,
  },
  themeToggle: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  themePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  themePillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  outlineBtn: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    marginBottom: 12,
  },
  outlineBtnText: {
    fontWeight: '600',
    fontSize: 16,
  },
})

