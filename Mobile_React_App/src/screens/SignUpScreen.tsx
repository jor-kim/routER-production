import { useNavigation, useRoute } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { MaterialIcons } from '@expo/vector-icons'
import { useEffect, useMemo, useState } from 'react'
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
import type { AuthStackParamList, SignUpRouteProp } from '../navigation/types'
import { ems, getThemeColors } from '../theme/colors'
import { font } from '../theme/fonts'

const KEY_HINT = 'Use the invite key from your manager/admin.'

export function SignUpScreen() {
  const { signUp } = useAuth()
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>()
  const route = useRoute<SignUpRouteProp>()
  const prefillKey = route.params?.key ?? ''
  const prefillEmail = route.params?.email ?? ''
  const [email, setEmail] = useState(prefillEmail)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [name, setName] = useState('')
  const [key, setKey] = useState(prefillKey)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const emailLocked = useMemo(
    () => (route.params?.email ?? '').trim().length > 0,
    [route.params?.email],
  )
  const keyLocked = useMemo(
    () => (route.params?.key ?? '').trim().length > 0,
    [route.params?.key],
  )

  useEffect(() => {
    const k = route.params?.key
    const e = route.params?.email
    if (k != null && String(k).trim().length > 0) setKey(String(k))
    if (e != null && String(e).trim().length > 0) setEmail(String(e))
  }, [route.params?.key, route.params?.email])

  const handleSubmit = async () => {
    if (submitting) return
    setError('')
    if (!email.trim() || !name.trim()) {
      setError('Fill in name and email')
      return
    }
    const keyUpper = key.trim().toUpperCase()
    if (!keyUpper) {
      setError('Enter your sign-up key')
      return
    }
    if (!password) {
      setError('Enter a password')
      return
    }

    setSubmitting(true)
    const result = await signUp(email.trim().toLowerCase(), password, name.trim(), keyUpper, 2)
    setSubmitting(false)

    if (!result.ok) {
      if (result.needsVerification && result.email) {
        navigation.navigate('VerifyEmail', { email: result.email })
        return
      }
      setError(result.error ?? `Invalid key. ${KEY_HINT}`)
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
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Landing'))}
          hitSlop={12}
          style={styles.backLink}
        >
          <Text style={[styles.backText, { color: c.textMuted }]}>← Back</Text>
        </Pressable>
        <Text style={[styles.h1, { color: c.text, fontFamily: font.bold }]}>Sign up</Text>
        <Text style={[styles.sub, { color: c.textMuted }]}>
          Create your account using your invite key, then the app will register you in AWS.
        </Text>

        <View style={styles.form}>
          <Text style={[styles.label, { color: c.textMuted }]}>Full name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Jane Smith"
            placeholderTextColor={c.textPlaceholder}
            autoComplete="name"
            style={[
              styles.input,
              { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.text },
            ]}
          />
          <Text style={[styles.label, { color: c.textMuted }]}>
            Email{emailLocked ? ' (from invite · locked)' : ''}
          </Text>
          <TextInput
            value={email}
            onChangeText={emailLocked ? undefined : setEmail}
            editable={!emailLocked}
            placeholder="you@example.com"
            placeholderTextColor={c.textPlaceholder}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            style={[
              styles.input,
              {
                backgroundColor: c.inputBg,
                borderColor: c.inputBorder,
                color: c.text,
                opacity: emailLocked ? 0.85 : 1,
              },
            ]}
          />
          <Text style={[styles.label, { color: c.textMuted }]}>Password</Text>
          <View
            style={[
              styles.inputRow,
              { backgroundColor: c.inputBg, borderColor: c.inputBorder, borderWidth: 1 },
            ]}
          >
            <TextInput
              value={password}
              onChangeText={setPassword}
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
          <Text style={[styles.label, { color: c.textMuted }]}>
            Sign-up key (required){keyLocked ? ' · locked' : ''}
          </Text>
          <TextInput
            value={key}
            onChangeText={keyLocked ? undefined : setKey}
            editable={!keyLocked}
            placeholder="From invite email or URL"
            placeholderTextColor={c.textPlaceholder}
            autoCapitalize="characters"
            style={[
              styles.input,
              styles.keyInput,
              {
                backgroundColor: c.inputBg,
                borderColor: c.inputBorder,
                color: c.text,
                opacity: keyLocked ? 0.85 : 1,
              },
            ]}
          />
          <Text style={[styles.hint, { color: theme === 'dark' ? 'rgba(255,255,255,0.5)' : c.gray500 }]}>
            {KEY_HINT}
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
              <Text style={styles.primaryBtnText}>Create account</Text>
            )}
          </Pressable>
        </View>

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: c.textMuted }]}>Already have an account? </Text>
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
  root: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: 24,
  },
  centerBlock: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  backLink: {
    alignSelf: 'flex-start',
    marginBottom: 16,
  },
  backText: {
    fontSize: 15,
    fontWeight: '600',
  },
  h1: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 8,
  },
  sub: {
    fontSize: 14,
    marginBottom: 24,
    lineHeight: 20,
  },
  form: {
    gap: 2,
  },
  label: {
    fontSize: 14,
    marginBottom: 4,
    marginTop: 4,
  },
  input: {
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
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
  keyInput: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
  hint: {
    fontSize: 12,
    marginBottom: 8,
  },
  error: {
    fontSize: 14,
    marginBottom: 8,
  },
  primaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 24,
  },
  footerText: {
    fontSize: 14,
  },
  link: {
    fontSize: 14,
    fontWeight: '600',
  },
})
