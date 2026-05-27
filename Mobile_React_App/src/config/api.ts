const FALLBACK_API_BASE_URL = 'https://v40wuadvd4.execute-api.us-east-1.amazonaws.com/prod'

export const API_BASE_URL =
  (process.env.EXPO_PUBLIC_API_URL ?? FALLBACK_API_BASE_URL).replace(/\/+$/, '')

export const COGNITO_REGION = process.env.EXPO_PUBLIC_COGNITO_REGION ?? 'us-east-1'
export const COGNITO_CLIENT_ID = process.env.EXPO_PUBLIC_COGNITO_CLIENT_ID ?? ''
export const COGNITO_USER_POOL_ID = process.env.EXPO_PUBLIC_COGNITO_USER_POOL_ID ?? ''

export function hasCognitoConfig() {
  return COGNITO_CLIENT_ID.length > 0 && COGNITO_USER_POOL_ID.length > 0
}
