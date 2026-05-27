import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'

export type AuthStackParamList = {
  Landing: undefined
  Login: undefined
  SignUp: { key?: string; email?: string } | undefined
  VerifyEmail: { email: string }
  NewPassword: { email: string; session: string }
  ForgotPassword: undefined
  ResetPassword: { email: string }
}

export type AppStackParamList = {
  Main: undefined
  ChangePassword: undefined
}

export type AuthNav = NativeStackNavigationProp<AuthStackParamList>
export type AppNav = NativeStackNavigationProp<AppStackParamList>

export type MainTabParamList = {
  OffloadTimes: undefined
  Routing: undefined
  Profile: undefined
}

export type SignUpRouteProp = RouteProp<AuthStackParamList, 'SignUp'>
