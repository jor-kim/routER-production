import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, created, badRequest, serverError } from '../response'
import { requireAuth, parseBody } from '../types'

async function getLatestSuggestionsForUser(
  event: APIGatewayProxyEvent,
  _params: Record<string, string>,
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    const userRes = await query(`SELECT user_id FROM users WHERE cognito_sub = $1`, [auth.sub])
    if (userRes.rows.length === 0) {
      return ok({ route_id: null, suggestions: [], count: 0 })
    }
    const userId = userRes.rows[0].user_id as string

    const latest = await query(
      `SELECT r.route_id
       FROM routes r
       JOIN shifts s ON s.shift_id = r.shift_id
       WHERE s.user_id = $1
       ORDER BY r.created_at DESC
       LIMIT 1`,
      [userId],
    )
    if (latest.rows.length === 0) {
      return ok({ route_id: null, suggestions: [], count: 0 })
    }
    const routeId = latest.rows[0].route_id as string

    const result = await query(
      `SELECT rs.suggestion_id, rs.route_id, rs.hospital_id,
              rs.suggestion_rank, rs.estimated_travel_minutes,
              rs.hospital_wall_time_minutes, rs.total_score, rs.created_at,
              h.hospital_name
       FROM route_suggestions rs
       JOIN hospitals h ON rs.hospital_id = h.hospital_id
       WHERE rs.route_id = $1
       ORDER BY rs.suggestion_rank ASC`,
      [routeId],
    )
    return ok({ suggestions: result.rows, route_id: routeId, count: result.rows.length })
  } catch (err) {
    console.error('getLatestSuggestionsForUser error:', err)
    return serverError()
  }
}

async function getSuggestionsForRoute(
  event: APIGatewayProxyEvent,
  params: Record<string, string>,
): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT rs.suggestion_id, rs.route_id, rs.hospital_id,
              rs.suggestion_rank, rs.estimated_travel_minutes,
              rs.hospital_wall_time_minutes, rs.total_score, rs.created_at,
              h.hospital_name
       FROM route_suggestions rs
       JOIN hospitals h ON rs.hospital_id = h.hospital_id
       WHERE rs.route_id = $1
       ORDER BY rs.suggestion_rank ASC`,
      [params.routeId],
    )
    return ok({ suggestions: result.rows, route_id: params.routeId, count: result.rows.length })
  } catch (err) {
    console.error('getSuggestionsForRoute error:', err)
    return serverError()
  }
}

async function createSuggestions(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const body = parseBody<{
      route_id: string
      suggestions: Array<{
        hospital_id: string
        suggestion_rank: number
        estimated_travel_minutes: number
        hospital_wall_time_minutes: number
        total_score: number
      }>
    }>(event)

    if (!body.route_id || !body.suggestions || body.suggestions.length === 0) {
      return badRequest('route_id and suggestions array are required')
    }

    const inserted = []
    for (const s of body.suggestions) {
      const result = await query(
        `INSERT INTO route_suggestions
           (route_id, hospital_id, suggestion_rank, estimated_travel_minutes,
            hospital_wall_time_minutes, total_score)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [body.route_id, s.hospital_id, s.suggestion_rank, s.estimated_travel_minutes, s.hospital_wall_time_minutes, s.total_score],
      )
      inserted.push(result.rows[0])
    }

    return created({ suggestions: inserted, count: inserted.length })
  } catch (err) {
    console.error('createSuggestions error:', err)
    return serverError()
  }
}

export const routeSuggestionRoutes: Route[] = [
  { method: 'GET', path: '/route-suggestions/latest', handler: getLatestSuggestionsForUser },
  { method: 'GET', path: '/route-suggestions/:routeId', handler: getSuggestionsForRoute },
  { method: 'POST', path: '/route-suggestions', handler: createSuggestions },
]
