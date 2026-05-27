import { useNavigation } from '@react-navigation/native'
import { MaterialIcons } from '@expo/vector-icons'
import { useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { ems, getThemeColors } from '../theme/colors'
import { font } from '../theme/fonts'

export function ChangePasswordScreen() {
  const { changePassword } = useAuth()
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (submitting) return
    setError('')
    setSuccess(false)

    if (!currentPassword) {
      setError('Enter your current password')
      return
    }
    if (!newPassword) {
      setError('Enter a new password')
      return
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters')
      return
    }

    setSubmitting(true)
    const result = await changePassword(currentPassword, newPassword)
    setSubmitting(false)

    if (result.ok) {
      setSuccess(true)
      setCurrentPassword('')
      setNewPassword('')
    } else {
      setError(result.error ?? 'Unable to change password.')
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: c.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            flexGrow: 1,
            paddingTop: Math.max(insets.top, 16),
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.centerBlock}>
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={12}
            style={styles.backLink}
          >
            <Text style={[styles.backText, { color: c.textMuted }]}>← Back</Text>
          </Pressable>
          <Text style={[styles.h1, { color: c.text, fontFamily: font.bold }]}>Change password</Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            Enter your current password and choose a new one.
          </Text>

          <View style={styles.form}>
            <Text style={[styles.label, { color: c.textMuted }]}>Current password</Text>
            <View
              style={[
                styles.inputRow,
                { backgroundColor: c.inputBg, borderColor: c.inputBorder, borderWidth: 1 },
              ]}
            >
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="••••••••"
                placeholderTextColor={c.textPlaceholder}
                secureTextEntry={!showCurrentPassword}
                autoComplete="current-password"
                style={[styles.inputInner, { backgroundColor: 'transparent', color: c.text }]}
              />
              <Pressable
                onPress={() => setShowCurrentPassword((v) => !v)}
                hitSlop={8}
                style={styles.eyeBtn}
              >
                <MaterialIcons
                  name={showCurrentPassword ? 'visibility' : 'visibility-off'}
                  size={22}
                  color={c.textMuted}
                />
              </Pressable>
            </View>
            <Text style={[styles.label, { color: c.textMuted }]}>New password</Text>
            <View
              style={[
                styles.inputRow,
                { backgroundColor: c.inputBg, borderColor: c.inputBorder, borderWidth: 1 },
              ]}
            >
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="••••••••"
                placeholderTextColor={c.textPlaceholder}
                secureTextEntry={!showNewPassword}
                autoComplete="new-password"
                style={[styles.inputInner, { backgroundColor: 'transparent', color: c.text }]}
              />
              <Pressable
                onPress={() => setShowNewPassword((v) => !v)}
                hitSlop={8}
                style={styles.eyeBtn}
              >
                <MaterialIcons
                  name={showNewPassword ? 'visibility' : 'visibility-off'}
                  size={22}
                  color={c.textMuted}
                />
              </Pressable>
            </View>
            <Text style={[styles.hint, { color: c.textMuted }]}>
              Min 8 characters, uppercase, lowercase, and a number
            </Text>

            {error ? <Text style={[styles.error, { color: ems.red }]}>{error}</Text> : null}
            {success ? (
              <Text style={[styles.success, { color: c.green }]}>Password changed successfully.</Text>
            ) : null}

            <Pressable
              onPress={handleSubmit}
              disabled={submitting}
              style={({ pressed }) => [
                styles.primaryBtn,
                { backgroundColor: ems.red },
                (pressed || submitting) && { opacity: 0.9 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>Change password</Text>
              )}
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 24 },
  centerBlock: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  backLink: { alignSelf: 'flex-start', marginBottom: 16 },
  backText: { fontSize: 15, fontWeight: '600' },
  h1: { fontSize: 24, fontWeight: '700', marginBottom: 8 },
  sub: { fontSize: 14, marginBottom: 24, lineHeight: 20 },
  form: { gap: 6 },
  label: { fontSize: 14, marginBottom: 4 },
  input: {
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    fontSize: 16,
    marginBottom: 12,
  },
  inputRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    marginBottom: 12,
    paddingRight: 8,
  },
  inputInner: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
  },
  eyeBtn: {
    padding: 8,
  },
  hint: { fontSize: 12, marginBottom: 8 },
  error: { fontSize: 14, marginBottom: 8 },
  success: { fontSize: 14, marginBottom: 8 },
  primaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
})
