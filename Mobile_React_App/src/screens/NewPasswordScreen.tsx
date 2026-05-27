import { useNavigation, useRoute } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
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
import type { AuthStackParamList } from '../navigation/types'
import { ems, getThemeColors } from '../theme/colors'
import { font } from '../theme/fonts'

type ScreenRoute = RouteProp<AuthStackParamList, 'NewPassword'>

export function NewPasswordScreen() {
  const { completeNewPassword } = useAuth()
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>()
  const route = useRoute<ScreenRoute>()
  const { email, session } = route.params

  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (submitting) return
    setError('')

    if (!newPassword) {
      setError('Enter a new password')
      return
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }

    setSubmitting(true)
    const result = await completeNewPassword(email, newPassword, session)
    setSubmitting(false)

    if (!result.ok) {
      setError(result.error ?? 'Unable to set new password.')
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
            justifyContent: 'center',
            paddingTop: Math.max(insets.top, 16),
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.centerBlock}>
          <Pressable
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Login'))}
            hitSlop={12}
            style={styles.backLink}
          >
            <Text style={[styles.backText, { color: c.textMuted }]}>← Back to login</Text>
          </Pressable>
          <Text style={[styles.h1, { color: c.text, fontFamily: font.bold }]}>Set a new password</Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            Your account for{' '}
            <Text style={{ color: c.text, fontWeight: '600' }}>{email}</Text>
            {' '}requires a new password before you can continue.
          </Text>

          <View style={styles.form}>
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
                secureTextEntry={!showPassword}
                autoComplete="new-password"
                style={[styles.inputInner, { backgroundColor: 'transparent', color: c.text }]}
              />
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={8}
                style={styles.eyeBtn}
              >
                <MaterialIcons
                  name={showPassword ? 'visibility' : 'visibility-off'}
                  size={22}
                  color={c.textMuted}
                />
              </Pressable>
            </View>
            <Text style={[styles.hint, { color: c.textMuted }]}>
              Min 8 characters, uppercase, lowercase, and a number
            </Text>
            {error ? <Text style={[styles.error, { color: ems.red }]}>{error}</Text> : null}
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
                <Text style={styles.primaryBtnText}>Save new password</Text>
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
    marginBottom: 4,
  },
  inputRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    marginBottom: 4,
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
  primaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
})
