import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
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

export function LoginScreen() {
  const { login } = useAuth()
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (submitting) return
    setError('')
    if (!email.trim()) {
      setError('Enter your email')
      return
    }
    if (!password) {
      setError('Enter your password')
      return
    }

    setSubmitting(true)
    const result = await login(email.trim().toLowerCase(), password)
    setSubmitting(false)

    if (result.ok) return

    if ('challenge' in result) {
      if (result.challenge === 'NEW_PASSWORD_REQUIRED') {
        navigation.navigate('NewPassword', {
          email: result.email,
          session: result.session,
        })
        return
      }
      if (result.challenge === 'USER_NOT_CONFIRMED') {
        navigation.navigate('VerifyEmail', { email: result.email })
        return
      }
    }

    if ('error' in result) {
      setError(result.error)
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
        <Text style={[styles.h1, { color: c.text, fontFamily: font.bold }]}>Log in</Text>
        <Text style={[styles.sub, { color: c.textMuted }]}>
          Sign in with your Cognito account to access live AWS data.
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
              {
                backgroundColor: c.inputBg,
                borderColor: c.inputBorder,
                color: c.text,
                borderWidth: 1,
              },
            ]}
          />
          <Text style={[styles.label, { color: c.textMuted }]}>Password</Text>
          <View
            style={[
              styles.inputRow,
              {
                backgroundColor: c.inputBg,
                borderColor: c.inputBorder,
                borderWidth: 1,
              },
            ]}
          >
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={c.textPlaceholder}
              secureTextEntry={!showPassword}
              autoComplete="password"
              style={[
                styles.inputInner,
                {
                  backgroundColor: 'transparent',
                  color: c.text,
                },
              ]}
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
              <Text style={styles.primaryBtnText}>Log in</Text>
            )}
          </Pressable>
        </View>

        <Pressable
          onPress={() => navigation.navigate('ForgotPassword')}
          hitSlop={8}
          style={styles.forgotLink}
        >
          <Text style={[styles.forgotText, { color: c.textMuted }]}>Forgot password?</Text>
        </Pressable>

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: c.textMuted }]}>Don&apos;t have an account? </Text>
          <Pressable onPress={() => navigation.navigate('SignUp')} hitSlop={8}>
            <Text style={[styles.link, { color: ems.red }]}>Sign up</Text>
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
    gap: 6,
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
  error: {
    fontSize: 14,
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
  forgotLink: {
    alignSelf: 'center',
    marginTop: 16,
  },
  forgotText: {
    fontSize: 14,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 16,
  },
  footerText: {
    fontSize: 14,
  },
  link: {
    fontSize: 14,
    fontWeight: '600',
  },
})
