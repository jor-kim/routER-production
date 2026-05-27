import {
  CognitoIdentityProviderClient,
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  AdminInitiateAuthCommand,
  AdminGetUserCommand,
  AdminUpdateUserAttributesCommand,
  AdminAddUserToGroupCommand,
  AdminListGroupsForUserCommand,
  AdminDeleteUserCommand,
  MessageActionType,
  AuthFlowType,
} from '@aws-sdk/client-cognito-identity-provider'

const cognito = new CognitoIdentityProviderClient({})
const USER_POOL_ID = process.env.COGNITO_USER_POOL_ID!
const CLIENT_ID = process.env.COGNITO_CLIENT_ID!

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function sendWithTimeout<T>(
  actionLabel: string,
  fn: (abortSignal: AbortSignal) => Promise<T>,
  timeoutMs = 2500,
): Promise<T> {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeoutMs)
  try {
    return await fn(ac.signal)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`${actionLabel} failed (or timed out after ${timeoutMs}ms): ${msg}`)
  } finally {
    clearTimeout(t)
  }
}

export interface CognitoTokens {
  accessToken: string
  idToken: string
  refreshToken: string
  expiresIn: number
}

export async function createCognitoUser(
  email: string,
  name: string,
  tempPassword: string,
  attributes: Record<string, string>,
): Promise<string> {
  const userAttributes = [
    { Name: 'email', Value: email },
    { Name: 'name', Value: name },
    { Name: 'email_verified', Value: 'true' },
    ...Object.entries(attributes).map(([k, v]) => ({ Name: `custom:${k}`, Value: v })),
  ]

  const result = await cognito.send(
    new AdminCreateUserCommand({
      UserPoolId: USER_POOL_ID,
      Username: email,
      TemporaryPassword: tempPassword,
      UserAttributes: userAttributes,
      MessageAction: MessageActionType.SUPPRESS,
    }),
  )

  const sub = result.User?.Attributes?.find((a) => a.Name === 'sub')?.Value
  if (!sub) throw new Error('Failed to get user sub from Cognito')
  return sub
}

export async function setUserPassword(email: string, password: string): Promise<void> {
  await cognito.send(
    new AdminSetUserPasswordCommand({
      UserPoolId: USER_POOL_ID,
      Username: email,
      Password: password,
      Permanent: true,
    }),
  )
}

export async function authenticateUser(email: string, password: string): Promise<CognitoTokens> {
  const result = await cognito.send(
    new AdminInitiateAuthCommand({
      UserPoolId: USER_POOL_ID,
      ClientId: CLIENT_ID,
      AuthFlow: AuthFlowType.ADMIN_USER_PASSWORD_AUTH,
      AuthParameters: {
        USERNAME: email,
        PASSWORD: password,
      },
    }),
  )

  const auth = result.AuthenticationResult
  if (!auth?.AccessToken || !auth?.IdToken || !auth?.RefreshToken) {
    throw new Error('Authentication failed: missing tokens')
  }

  return {
    accessToken: auth.AccessToken,
    idToken: auth.IdToken,
    refreshToken: auth.RefreshToken,
    expiresIn: auth.ExpiresIn || 3600,
  }
}

export async function refreshTokens(refreshToken: string): Promise<CognitoTokens> {
  const result = await cognito.send(
    new AdminInitiateAuthCommand({
      UserPoolId: USER_POOL_ID,
      ClientId: CLIENT_ID,
      AuthFlow: AuthFlowType.REFRESH_TOKEN_AUTH,
      AuthParameters: {
        REFRESH_TOKEN: refreshToken,
      },
    }),
  )

  const auth = result.AuthenticationResult
  if (!auth?.AccessToken || !auth?.IdToken) {
    throw new Error('Token refresh failed')
  }

  return {
    accessToken: auth.AccessToken,
    idToken: auth.IdToken,
    refreshToken: refreshToken,
    expiresIn: auth.ExpiresIn || 3600,
  }
}

export async function getCognitoUser(email: string) {
  return cognito.send(
    new AdminGetUserCommand({ UserPoolId: USER_POOL_ID, Username: email }),
  )
}

export async function updateCognitoAttributes(email: string, attributes: Record<string, string>) {
  await cognito.send(
    new AdminUpdateUserAttributesCommand({
      UserPoolId: USER_POOL_ID,
      Username: email,
      UserAttributes: Object.entries(attributes).map(([k, v]) => ({
        Name: k.startsWith('custom:') ? k : `custom:${k}`,
        Value: v,
      })),
    }),
  )
}

export async function deleteCognitoUser(email: string) {
  await cognito.send(
    new AdminDeleteUserCommand({ UserPoolId: USER_POOL_ID, Username: email }),
  )
}

export async function ensureUserInGroup(email: string, groupName: string): Promise<void> {
  // IMPORTANT: This must never hang long enough to time out Lambda/APIGW.
  // In a VPC without NAT/egress, Cognito public endpoints can stall.
  const existing = await sendWithTimeout(
    'AdminListGroupsForUser',
    (abortSignal) =>
      cognito.send(
        new AdminListGroupsForUserCommand({ UserPoolId: USER_POOL_ID, Username: email }),
        { abortSignal },
      ),
  )
  const groups = existing.Groups ?? []
  if (groups.some((g) => g.GroupName === groupName)) return

  // Small backoff helps avoid throttling loops if multiple logins race.
  await sleep(50)

  await sendWithTimeout(
    'AdminAddUserToGroup',
    (abortSignal) =>
      cognito.send(
        new AdminAddUserToGroupCommand({
          UserPoolId: USER_POOL_ID,
          Username: email,
          GroupName: groupName,
        }),
        { abortSignal },
      ),
  )
}
