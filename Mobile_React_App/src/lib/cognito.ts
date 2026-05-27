import { COGNITO_CLIENT_ID, COGNITO_REGION, hasCognitoConfig } from '../config/api'

export interface CognitoTokens {
  idToken: string
  accessToken: string
  refreshToken: string
}

interface CognitoAuthResult {
  IdToken?: string
  AccessToken?: string
  RefreshToken?: string
}

class CognitoConfigError extends Error {}

function ensureCognitoConfig() {
  if (!hasCognitoConfig()) {
    throw new CognitoConfigError(
      'Missing Cognito settings. Set EXPO_PUBLIC_COGNITO_USER_POOL_ID and EXPO_PUBLIC_COGNITO_CLIENT_ID.',
    )
  }
}

async function callCognito<T>(target: string, body: Record<string, unknown>): Promise<T> {
  ensureCognitoConfig()
  const response = await fetch(`https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(body),
  })

  const payload = (await response.json()) as { message?: string; __type?: string } & T
  if (!response.ok) {
    const message = payload.message ?? payload.__type ?? `Cognito ${target} failed`
    throw new Error(message)
  }
  return payload
}

function toTokens(result: CognitoAuthResult, existingRefreshToken?: string): CognitoTokens {
  if (!result.IdToken || !result.AccessToken) {
    throw new Error('Authentication succeeded but tokens were missing.')
  }

  const refreshToken = result.RefreshToken ?? existingRefreshToken
  if (!refreshToken) {
    throw new Error('Refresh token was not returned by Cognito.')
  }

  return {
    idToken: result.IdToken,
    accessToken: result.AccessToken,
    refreshToken,
  }
}

export type SignInResult =
  | { type: 'SUCCESS'; tokens: CognitoTokens }
  | { type: 'NEW_PASSWORD_REQUIRED'; session: string; email: string }

export async function signInWithPassword(email: string, password: string): Promise<SignInResult> {
  const result = await callCognito<{
    AuthenticationResult?: CognitoAuthResult
    ChallengeName?: string
    Session?: string
  }>('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: COGNITO_CLIENT_ID,
    AuthParameters: {
      USERNAME: email,
      PASSWORD: password,
    },
  })

  if (result.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
    if (!result.Session) throw new Error('Cognito returned NEW_PASSWORD_REQUIRED but no session.')
    return { type: 'NEW_PASSWORD_REQUIRED', session: result.Session, email }
  }

  if (result.ChallengeName) {
    throw new Error(`Unsupported Cognito challenge: ${result.ChallengeName}`)
  }

  return { type: 'SUCCESS', tokens: toTokens(result.AuthenticationResult ?? {}) }
}

export async function respondToNewPasswordChallenge(
  email: string,
  newPassword: string,
  session: string,
): Promise<CognitoTokens> {
  const result = await callCognito<{ AuthenticationResult?: CognitoAuthResult }>('RespondToAuthChallenge', {
    ClientId: COGNITO_CLIENT_ID,
    ChallengeName: 'NEW_PASSWORD_REQUIRED',
    Session: session,
    ChallengeResponses: {
      USERNAME: email,
      NEW_PASSWORD: newPassword,
    },
  })
  return toTokens(result.AuthenticationResult ?? {})
}

export async function signUpWithPassword(email: string, password: string, name: string): Promise<void> {
  await callCognito('SignUp', {
    ClientId: COGNITO_CLIENT_ID,
    Username: email,
    Password: password,
    UserAttributes: [
      { Name: 'email', Value: email },
      { Name: 'name', Value: name },
    ],
  })
}

export async function refreshTokens(refreshToken: string): Promise<CognitoTokens> {
  const result = await callCognito<{ AuthenticationResult?: CognitoAuthResult }>('InitiateAuth', {
    AuthFlow: 'REFRESH_TOKEN_AUTH',
    ClientId: COGNITO_CLIENT_ID,
    AuthParameters: {
      REFRESH_TOKEN: refreshToken,
    },
  })

  return toTokens(result.AuthenticationResult ?? {}, refreshToken)
}

export async function confirmSignUp(email: string, code: string): Promise<void> {
  await callCognito('ConfirmSignUp', {
    ClientId: COGNITO_CLIENT_ID,
    Username: email,
    ConfirmationCode: code,
  })
}

export async function resendConfirmationCode(email: string): Promise<void> {
  await callCognito('ResendConfirmationCode', {
    ClientId: COGNITO_CLIENT_ID,
    Username: email,
  })
}

export async function forgotPassword(email: string): Promise<void> {
  await callCognito('ForgotPassword', {
    ClientId: COGNITO_CLIENT_ID,
    Username: email,
  })
}

export async function confirmForgotPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  await callCognito('ConfirmForgotPassword', {
    ClientId: COGNITO_CLIENT_ID,
    Username: email,
    ConfirmationCode: code,
    Password: newPassword,
  })
}

export async function changePassword(
  accessToken: string,
  previousPassword: string,
  proposedPassword: string,
): Promise<void> {
  await callCognito('ChangePassword', {
    AccessToken: accessToken,
    PreviousPassword: previousPassword,
    ProposedPassword: proposedPassword,
  })
}

export function isCognitoConfigError(err: unknown): boolean {
  return err instanceof CognitoConfigError
}
