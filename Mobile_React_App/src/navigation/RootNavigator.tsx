import { NavigationContainer, DefaultTheme, DarkTheme, type LinkingOptions } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import * as Linking from 'expo-linking'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { getThemeColors } from '../theme/colors'
import type { AppStackParamList, AuthStackParamList } from './types'
import { MainTabs } from './MainTabs'
import { LandingScreen } from '../screens/LandingScreen'
import { LoginScreen } from '../screens/LoginScreen'
import { SignUpScreen } from '../screens/SignUpScreen'
import { VerifyEmailScreen } from '../screens/VerifyEmailScreen'
import { NewPasswordScreen } from '../screens/NewPasswordScreen'
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen'
import { ResetPasswordScreen } from '../screens/ResetPasswordScreen'
import { ChangePasswordScreen } from '../screens/ChangePasswordScreen'

const AuthStack = createNativeStackNavigator<AuthStackParamList>()
const AppStack = createNativeStackNavigator<AppStackParamList>()

const prefix = Linking.createURL('/')

const linking: LinkingOptions<AuthStackParamList> = {
  prefixes: [prefix, 'routerapp://'],
  config: {
    screens: {
      SignUp: {
        path: 'signup',
        parse: {
          key: (key: string) => key,
          email: (email: string) => decodeURIComponent(email),
        },
      },
      Login: 'login',
      Landing: '',
    },
  },
}

function AuthNavigator() {
  return (
    <AuthStack.Navigator initialRouteName="Landing" screenOptions={{ headerShown: false }}>
      <AuthStack.Screen name="Landing" component={LandingScreen} />
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="SignUp" component={SignUpScreen} />
      <AuthStack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
      <AuthStack.Screen name="NewPassword" component={NewPasswordScreen} />
      <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <AuthStack.Screen name="ResetPassword" component={ResetPasswordScreen} />
    </AuthStack.Navigator>
  )
}

function AppNavigator() {
  const { theme } = useTheme()
  const c = getThemeColors(theme)

  return (
    <AppStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: c.headerBg },
        headerTintColor: c.text,
        headerTitleStyle: { fontWeight: '600' },
        contentStyle: { backgroundColor: c.bg },
      }}
    >
      <AppStack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
      <AppStack.Screen
        name="ChangePassword"
        component={ChangePasswordScreen}
        options={{ headerShown: false }}
      />
    </AppStack.Navigator>
  )
}

export function RootNavigator() {
  const { user } = useAuth()
  const { theme } = useTheme()
  const c = getThemeColors(theme)

  const navTheme =
    theme === 'dark'
      ? {
          ...DarkTheme,
          colors: {
            ...DarkTheme.colors,
            primary: c.text,
            background: c.bg,
            card: c.headerBg,
            text: c.text,
            border: c.headerBorder,
          },
        }
      : {
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            primary: c.text,
            background: c.bg,
            card: c.headerBg,
            text: c.text,
            border: c.headerBorder,
          },
        }

  return (
    <NavigationContainer theme={navTheme} linking={user == null ? linking : undefined}>
      {user == null ? <AuthNavigator /> : <AppNavigator />}
    </NavigationContainer>
  )
}
