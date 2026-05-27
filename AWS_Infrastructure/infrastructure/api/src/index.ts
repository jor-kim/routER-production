import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { authRoutes } from './routes/auth'
import { userRoutes } from './routes/users'
import { contractRoutes } from './routes/contracts'
import { hospitalRoutes } from './routes/hospitals'
import { hospitalSpecialtyRoutes } from './routes/hospitalSpecialties'
import { hospitalLoadRoutes } from './routes/hospitalLoad'
import { ambulanceRoutes } from './routes/ambulances'
import { telemetryRoutes } from './routes/telemetry'
import { shiftRoutes } from './routes/shifts'
import { routeRoutes } from './routes/routes'
import { routeSuggestionRoutes } from './routes/routeSuggestions'
import { assetRoutes } from './routes/assets'
import { ok, notFound, cors } from './response'

export interface Route {
  method: string
  path: string
  handler: (event: APIGatewayProxyEvent, params: Record<string, string>) => Promise<APIGatewayProxyResult>
}

export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const patternParts = pattern.split('/').filter(Boolean)
  const pathParts = path.split('/').filter(Boolean)
  if (patternParts.length !== pathParts.length) return null

  const params: Record<string, string> = {}
  for (let i = 0; i < patternParts.length; i++) {
    if (patternParts[i].startsWith(':')) {
      params[patternParts[i].slice(1)] = decodeURIComponent(pathParts[i])
    } else if (patternParts[i] !== pathParts[i]) {
      return null
    }
  }
  return params
}

const allRoutes: Route[] = [
  ...authRoutes,
  ...userRoutes,
  ...contractRoutes,
  ...hospitalRoutes,
  ...hospitalSpecialtyRoutes,
  ...hospitalLoadRoutes,
  ...ambulanceRoutes,
  ...telemetryRoutes,
  ...shiftRoutes,
  ...routeRoutes,
  ...routeSuggestionRoutes,
  ...assetRoutes,
]

export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  if (event.httpMethod === 'OPTIONS') return cors()

  const { httpMethod: method, path } = event

  if (path === '/health' && method === 'GET') {
    return ok({ status: 'healthy', timestamp: new Date().toISOString() })
  }

  for (const route of allRoutes) {
    if (route.method !== method) continue
    const params = matchPath(route.path, path)
    if (params !== null) {
      try {
        return await route.handler(event, params)
      } catch (err) {
        console.error(`Unhandled error on ${method} ${path}:`, err)
        return {
          statusCode: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({ error: 'Internal server error' }),
        }
      }
    }
  }

  return notFound()
}
