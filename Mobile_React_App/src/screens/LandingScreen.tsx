import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../context/ThemeContext'
import type { AuthStackParamList } from '../navigation/types'
import { ems, getThemeColors } from '../theme/colors'
import { font } from '../theme/fonts'

export function LandingScreen() {
  const { theme, themePreference, toggleTheme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>()

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      {themePreference !== 'system' ? (
        <Pressable
          onPress={toggleTheme}
          style={[styles.themeBtn, { top: Math.max(insets.top, 12) }]}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          <MaterialIcons
            name={theme === 'dark' ? 'light-mode' : 'dark-mode'}
            size={22}
            color={c.text}
          />
        </Pressable>
      ) : null}

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Math.max(insets.top, 48),
            paddingBottom: Math.max(insets.bottom, 32),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.logoBox}>
            <Image
              source={require('../../assets/splash-icon.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </View>

          <Text style={[styles.wordmark, { fontFamily: font.bold }]}>
            <Text style={{ color: c.text }}>rout</Text>
            <Text style={{ color: ems.red }}>ER</Text>
          </Text>

          <Text style={[styles.tagline, { color: c.textMuted }]}>
            Optimal hospital routing by offload and travel time — built for EMS crews.
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: c.inputBg, borderColor: c.inputBorder }]}>
          <Text style={[styles.cardTitle, { color: c.text, fontFamily: font.semi }]}>
            What you can do
          </Text>
          <Text style={[styles.cardLine, { color: c.textMuted }]}>
            • Browse ER offload times and filter by hospital or specialty.
          </Text>
          <Text style={[styles.cardLine, { color: c.textMuted }]}>
            • Compare destinations on a map and open directions when you choose a site.
          </Text>
          <Text style={[styles.cardLine, { color: c.textMuted }]}>
            • Connect to the routER AWS backend for authenticated, live operational data.
          </Text>
        </View>

        <View style={styles.ctas}>
          <Pressable
            onPress={() => navigation.navigate('Login')}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: ems.red },
              pressed && { opacity: 0.9 },
            ]}
          >
            <Text style={styles.primaryBtnText}>Log in</Text>
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate('SignUp')}
            style={({ pressed }) => [
              styles.secondaryBtn,
              {
                backgroundColor: theme === 'dark' ? 'rgba(255,255,255,0.08)' : c.bg,
                borderColor: theme === 'dark' ? 'rgba(255,255,255,0.25)' : c.inputBorder,
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: c.text }]}>Sign up</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  themeBtn: {
    position: 'absolute',
    right: 16,
    zIndex: 1,
    padding: 8,
  },
  scroll: {
    paddingHorizontal: 24,
    flexGrow: 1,
    justifyContent: 'center',
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  hero: {
    alignItems: 'center',
    marginBottom: 28,
  },
  logoBox: {
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  logoImage: {
    width: 120,
    height: 120,
  },
  wordmark: {
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 12,
    textAlign: 'center',
  },
  tagline: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 320,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 18,
    marginBottom: 28,
  },
  cardTitle: {
    fontSize: 16,
    marginBottom: 10,
  },
  cardLine: {
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 8,
  },
  ctas: {
    gap: 12,
  },
  primaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  secondaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 2,
  },
  secondaryBtnText: {
    fontWeight: '600',
    fontSize: 16,
  },
})

