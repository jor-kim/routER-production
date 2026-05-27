import {
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter'
import * as Notifications from 'expo-notifications'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { AuthProvider } from './src/context/AuthContext'
import { ThemeProvider, useTheme } from './src/context/ThemeContext'
import { persistedAuthFetch } from './src/lib/persistedAuthFetch'
import { prepareDropoffPayload, sendDropoffPut } from './src/lib/routeDropoffSubmit'
import { clearPendingDropoff, saveRoutingState } from './src/lib/routingPersistence'
import {
  ACTION_DROP_OFF,
  dismissDropOffPromptNotifications,
  ensureNotificationSetup,
} from './src/lib/shiftNotifications'
import { RootNavigator } from './src/navigation/RootNavigator'

function NotificationBootstrap() {
  useEffect(() => {
    void ensureNotificationSetup()
  }, [])

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(async (response) => {
      if (response.actionIdentifier !== ACTION_DROP_OFF) return
      const notification = response.notification
      const data = notification.request.content.data as { routeId?: string }
      const routeId = data?.routeId
      if (!routeId) return
      let succeeded = false
      try {
        const prep = await prepareDropoffPayload(routeId)
        if (!prep.ok) return
        const sent = await sendDropoffPut(persistedAuthFetch, prep.routeId, prep.dropoffOffsetSeconds)
        succeeded = sent.ok
        if (sent.ok) {
          await clearPendingDropoff()
          await saveRoutingState({
            routeId: null,
            navigatingToHospitalId: null,
            arrivalRecorded: false,
            droppedOffRecorded: true,
          })
        }
      } catch {
        // ignore
      }
      if (succeeded) {
        await dismissDropOffPromptNotifications(notification)
      }
    })
    return () => sub.remove()
  }, [])

  return null
}

function AppStatusBar() {
  const { theme } = useTheme()
  return <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
}

function AppNavigation() {
  return (
    <>
      <NotificationBootstrap />
      <AppStatusBar />
      <RootNavigator />
    </>
  )
}

export default function App() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
  })

  if (!fontsLoaded) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#1a1a2e',
        }}
      >
        <ActivityIndicator size="large" color="#c41e3a" />
      </View>
    )
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <AppNavigation />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
