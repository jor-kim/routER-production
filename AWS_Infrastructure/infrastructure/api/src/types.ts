import { APIGatewayProxyEvent } from 'aws-lambda'

export interface AuthUser {
  sub: string
  email: string
  userType: string
  contractId?: string
  groups?: string[]
}

export function getAuthUser(event: APIGatewayProxyEvent): AuthUser | null {
  const claims = event.requestContext.authorizer?.claims
  if (!claims) return null
  const groupsRaw = claims['cognito:groups'] as string[] | string | undefined
  const groups =
    typeof groupsRaw === 'string'
      ? groupsRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : Array.isArray(groupsRaw)
        ? groupsRaw
        : undefined
  return {
    sub: claims.sub,
    email: claims.email,
    userType: claims['custom:user_type'] || 'driver',
    contractId: claims['custom:contract_id'] || undefined,
    groups,
  }
}

export function requireAuth(event: APIGatewayProxyEvent): AuthUser {
  const user = getAuthUser(event)
  if (!user) throw new Error('Unauthorized')
  return user
}

export function requireRole(event: APIGatewayProxyEvent, ...roles: string[]): AuthUser {
  const user = requireAuth(event)
  if (!roles.includes(user.userType)) throw new Error('Forbidden')
  return user
}

export function parseBody<T = any>(event: APIGatewayProxyEvent): T {
  if (!event.body) throw new Error('Request body is required')
  return JSON.parse(event.body) as T
}

export function getQueryParam(event: APIGatewayProxyEvent, key: string): string | undefined {
  return event.queryStringParameters?.[key] ?? undefined
}
