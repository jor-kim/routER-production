import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { StyleSheet, Text, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { AppHeader } from '../components/AppHeader'
import { useTheme } from '../context/ThemeContext'
import { ems, getThemeColors } from '../theme/colors'
import { spacing } from '../theme/spacing'
import type { MainTabParamList } from './types'
import { useShiftLocationBootstrap } from '../hooks/useShiftLocationBootstrap'
import { OffloadTimesScreen } from '../screens/OffloadTimesScreen'
import { RoutingScreen } from '../screens/RoutingScreen'
import { ProfileScreen } from '../screens/ProfileScreen'
import { font } from '../theme/fonts'

const Tab = createBottomTabNavigator<MainTabParamList>()

const tabs: {
  name: 'OffloadTimes' | 'Routing'
  label: string
  icon: keyof typeof MaterialCommunityIcons.glyphMap
}[] = [
  { name: 'OffloadTimes', label: 'Offload times', icon: 'clock-outline' },
  { name: 'Routing', label: 'Routing', icon: 'map-search-outline' },
]

export function MainTabs() {
  const { theme } = useTheme()
  const c = getThemeColors(theme)
  const insets = useSafeAreaInsets()
  useShiftLocationBootstrap()

  return (
    <View style={[styles.shell, { backgroundColor: c.bg }]}>
      <AppHeader />
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
        }}
        tabBar={(props) => {
          const { state, descriptors, navigation } = props
          const bottomPad = Math.max(insets.bottom, 4)
          const activeRouteName = state.routes[state.index]?.name
          return (
            <View
              style={[
                styles.tabBar,
                {
                  backgroundColor: c.headerBg,
                  borderTopColor: c.headerBorder,
                  paddingBottom: bottomPad,
                },
              ]}
            >
              {tabs.map((tab) => {
                const targetRoute = state.routes.find((r) => r.name === tab.name)
                if (!targetRoute) return null
                const { options } = descriptors[targetRoute.key]
                const isFocused = activeRouteName === tab.name
                const onPress = () => {
                  const event = navigation.emit({
                    type: 'tabPress',
                    target: targetRoute.key,
                    canPreventDefault: true,
                  })
                  if (!isFocused && !event.defaultPrevented) {
                    navigation.navigate(tab.name)
                  }
                }
                return (
                  <Pressable
                    key={tab.name}
                    accessibilityRole="button"
                    accessibilityState={isFocused ? { selected: true } : {}}
                    accessibilityLabel={options.tabBarAccessibilityLabel}
                    onPress={onPress}
                    style={styles.tabBtn}
                  >
                    <MaterialCommunityIcons
                      name={tab.icon}
                      size={24}
                      color={isFocused ? ems.red : c.textMuted}
                      style={{ marginBottom: 1 }}
                    />
                    <Text
                      style={[
                        styles.tabLabel,
                        {
                          color: isFocused ? ems.red : c.textMuted,
                          fontFamily: font.semi,
                        },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          )
        }}
      >
        <Tab.Screen name="OffloadTimes" component={OffloadTimesScreen} />
        <Tab.Screen name="Routing" component={RoutingScreen} />
        <Tab.Screen name="Profile" component={ProfileScreen} />
      </Tab.Navigator>
    </View>
  )
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: spacing.tabBarHeight,
  },
  tabBtn: {
    flex: 1,
    paddingTop: 6,
    paddingBottom: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
})
