import { useNavigation, useRoute } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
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
import { confirmSignUp, resendConfirmationCode } from '../lib/cognito'
import type { AuthStackParamList } from '../navigation/types'
import { ems, getThemeColors } from '../theme/colors'
import { font } from '../theme/fonts'

type ScreenRoute = RouteProp<AuthStackParamList, 'VerifyEmail'>

export function VerifyEmailScreen() {
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>()
  const route = useRoute<ScreenRoute>()
  const emailFromRoute = route.params?.email ?? ''

  const [email, setEmail] = useState(emailFromRoute)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resent, setResent] = useState(false)

  const handleSubmit = async () => {
    if (submitting) return
    setError('')

    if (!email.trim()) {
      setError('Enter your email address')
      return
    }
    if (!code.trim()) {
      setError('Enter the verification code')
      return
    }

    setSubmitting(true)
    try {
      await confirmSignUp(email.trim().toLowerCase(), code.trim())
      navigation.navigate('Login')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleResend = async () => {
    if (!email.trim()) {
      setError('Enter your email to resend the code')
      return
    }
    setError('')
    try {
      await resendConfirmationCode(email.trim().toLowerCase())
      setResent(true)
      setTimeout(() => setResent(false), 4000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend code.')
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
            <Text style={[styles.backText, { color: c.textMuted }]}>← Back</Text>
          </Pressable>
          <Text style={[styles.h1, { color: c.text, fontFamily: font.bold }]}>Verify your email</Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            {emailFromRoute
              ? `We sent a verification code to ${emailFromRoute}. Enter it below.`
              : 'Enter your email and the verification code we sent you.'}
          </Text>

          <View style={styles.form}>
            {!emailFromRoute ? (
              <>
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
              </>
            ) : null}
            <Text style={[styles.label, { color: c.textMuted }]}>Verification code</Text>
            <TextInput
              value={code}
              onChangeText={setCode}
              placeholder="123456"
              placeholderTextColor={c.textPlaceholder}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              maxLength={6}
              style={[
                styles.input,
                styles.codeInput,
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
                <Text style={styles.primaryBtnText}>Verify email</Text>
              )}
            </Pressable>
          </View>

          <Pressable onPress={handleResend} hitSlop={8} style={styles.resendLink}>
            <Text style={[styles.resendText, { color: c.textMuted }]}>
              {resent ? 'Code resent!' : "Didn't get a code? Resend"}
            </Text>
          </Pressable>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: c.textMuted }]}>Already verified? </Text>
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
  codeInput: {
    textAlign: 'center',
    fontSize: 22,
    letterSpacing: 8,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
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
  resendLink: { alignSelf: 'center', marginTop: 16 },
  resendText: { fontSize: 14 },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 24,
  },
  footerText: { fontSize: 14 },
  link: { fontSize: 14, fontWeight: '600' },
})
