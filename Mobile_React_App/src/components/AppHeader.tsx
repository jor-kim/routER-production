import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useNavigation } from '@react-navigation/native'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ems, getThemeColors } from '../theme/colors'
import { font } from '../theme/fonts'
import { useTheme } from '../context/ThemeContext'

export function AppHeader() {
  const { theme, themePreference, toggleTheme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()

  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: Math.max(insets.top, 8),
          backgroundColor: c.headerBg,
          borderBottomColor: c.headerBorder,
        },
      ]}
    >
      <View style={styles.row}>
        <Text style={[styles.title, { fontFamily: font.semi }]}>
          <Text style={{ color: theme === 'dark' ? c.white : c.gray900 }}>rout</Text>
          <Text style={{ color: ems.red }}>ER</Text>
        </Text>
        <View style={styles.actions}>
          {themePreference !== 'system' ? (
            <Pressable
              onPress={toggleTheme}
              hitSlop={12}
              style={({ pressed }) => [styles.themeBtn, pressed && { opacity: 0.7 }]}
              accessibilityLabel={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <MaterialIcons
                name={theme === 'dark' ? 'light-mode' : 'dark-mode'}
                size={22}
                color={c.text}
              />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => navigation.navigate('Main' as never, { screen: 'Profile' } as never)}
            hitSlop={12}
            style={({ pressed }) => [styles.profileBtn, pressed && { opacity: 0.7 }]}
            accessibilityLabel="Open profile"
          >
            <MaterialIcons name="person" size={22} color={c.text} />
          </Pressable>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingBottom: 12,
    zIndex: 1000,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  themeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
})

