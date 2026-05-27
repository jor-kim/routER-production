import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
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
import { useTheme } from '../context/ThemeContext'
import { forgotPassword } from '../lib/cognito'
import type { AuthStackParamList } from '../navigation/types'
import { ems, getThemeColors } from '../theme/colors'
import { font } from '../theme/fonts'

export function ForgotPasswordScreen() {
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>()

  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (submitting) return
    setError('')

    if (!email.trim()) {
      setError('Enter your email address')
      return
    }

    setSubmitting(true)
    try {
      await forgotPassword(email.trim().toLowerCase())
      navigation.navigate('ResetPassword', { email: email.trim().toLowerCase() })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset code.')
    } finally {
      setSubmitting(false)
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
          <Text style={[styles.h1, { color: c.text, fontFamily: font.bold }]}>Forgot password</Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            Enter your email and we'll send a code to reset your password.
          </Text>

          <View style={styles.form}>
            <Text style={[styles.label, { color: c.textMuted }]}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={c.textPlaceholder}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              style={[
                styles.input,
                { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.text, borderWidth: 1 },
              ]}
            />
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
                <Text style={styles.primaryBtnText}>Send reset code</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: c.textMuted }]}>Remember your password? </Text>
            <Pressable onPress={() => navigation.navigate('Login')} hitSlop={8}>
              <Text style={[styles.link, { color: ems.red }]}>Log in</Text>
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
  error: { fontSize: 14, marginBottom: 8 },
  primaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 24,
  },
  footerText: { fontSize: 14 },
  link: { fontSize: 14, fontWeight: '600' },
})
