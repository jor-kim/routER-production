import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, created, badRequest, notFound, serverError } from '../response'
import { requireAuth, parseBody, getQueryParam } from '../types'

async function listRoutes(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const shiftId = getQueryParam(event, 'shift_id')

    let sql = `
      SELECT r.route_id, r.shift_id, r.hospital_specialty, r.navigation_history,
             r.arrival_hospital_id, r.start_travel_time, r.end_travel_time,
             r.dropped_off_patient_time, r.created_at, r.ambulance_id, r.decision_time_seconds
      FROM routes r WHERE 1=1`
    const values: any[] = []

    if (shiftId) {
      values.push(shiftId)
      sql += ` AND r.shift_id = $${values.length}`
    }

    sql += ` ORDER BY r.created_at DESC LIMIT 100`
    const result = await query(sql, values)
    return ok({ routes: result.rows, count: result.rows.length })
  } catch (err) {
    console.error('listRoutes error:', err)
    return serverError()
  }
}

async function getRoute(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT r.route_id, r.shift_id, r.hospital_specialty, r.navigation_history,
              ST_Y(r.start_location::geometry) AS start_lat,
              ST_X(r.start_location::geometry) AS start_long,
              r.arrival_hospital_id, r.start_travel_time, r.end_travel_time,
              r.dropped_off_patient_time, r.created_at, r.ambulance_id, r.decision_time_seconds,
              COALESCE(json_agg(json_build_object(
                'suggestion_id', rs.suggestion_id,
                'hospital_id', rs.hospital_id,
                'suggestion_rank', rs.suggestion_rank,
                'estimated_travel_minutes', rs.estimated_travel_minutes,
                'hospital_wall_time_minutes', rs.hospital_wall_time_minutes,
                'total_score', rs.total_score
              )) FILTER (WHERE rs.suggestion_id IS NOT NULL), '[]') AS suggestions
       FROM routes r
       LEFT JOIN route_suggestions rs ON r.route_id = rs.route_id
       WHERE r.route_id = $1
       GROUP BY r.route_id`,
      [params.id],
    )
    if (result.rows.length === 0) return notFound('Route not found')
    return ok({ route: result.rows[0] })
  } catch (err) {
    console.error('getRoute error:', err)
    return serverError()
  }
}

async function createRoute(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const body = parseBody<{
      shift_id: string
      hospital_specialty?: string
      start_lat?: number
      start_long?: number
      ambulance_id?: string
    }>(event)

    if (!body.shift_id) return badRequest('shift_id is required')

    const startLoc =
      body.start_lat != null && body.start_long != null
        ? `ST_SetSRID(ST_Point(${body.start_long}, ${body.start_lat}), 4326)`
        : 'NULL'

    const result = await query(
      `INSERT INTO routes (shift_id, hospital_specialty, start_location, ambulance_id)
       VALUES ($1, $2::hospital_specialty_type, ${startLoc}, $3)
       RETURNING route_id, shift_id, hospital_specialty, created_at, ambulance_id`,
      [body.shift_id, body.hospital_specialty ?? null, body.ambulance_id ?? null],
    )
    return created({ route: result.rows[0] })
  } catch (err) {
    console.error('createRoute error:', err)
    return serverError()
  }
}

async function updateRoute(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const body = parseBody<Record<string, any>>(event)
    const sets: string[] = []
    const values: any[] = []

    if (body.arrival_hospital_id !== undefined) {
      values.push(body.arrival_hospital_id)
      sets.push(`arrival_hospital_id = $${values.length}`)
    }
    if (body.start_travel_time !== undefined) {
      values.push(body.start_travel_time)
      sets.push(`start_travel_time = $${values.length}::timestamp`)
    }
    if (body.end_travel_time !== undefined) {
      values.push(body.end_travel_time)
      sets.push(`end_travel_time = $${values.length}::timestamp`)
    }
    if (body.dropped_off_patient_time !== undefined) {
      values.push(body.dropped_off_patient_time)
      sets.push(`dropped_off_patient_time = $${values.length}::timestamp`)
    }
    if (body.decision_time_seconds !== undefined) {
      values.push(body.decision_time_seconds)
      sets.push(`decision_time_seconds = $${values.length}`)
    }
    if (body.navigation_history !== undefined) {
      values.push(JSON.stringify(body.navigation_history))
      sets.push(`navigation_history = $${values.length}::jsonb`)
    }

    if (sets.length === 0) return badRequest('No fields to update')

    values.push(params.id)
    const result = await query(
      `UPDATE routes SET ${sets.join(', ')} WHERE route_id = $${values.length}
       RETURNING *`,
      values,
    )
    if (result.rows.length === 0) return notFound('Route not found')
    return ok({ route: result.rows[0] })
  } catch (err) {
    console.error('updateRoute error:', err)
    return serverError()
  }
}

export const routeRoutes: Route[] = [
  { method: 'GET', path: '/routes', handler: listRoutes },
  { method: 'GET', path: '/routes/:id', handler: getRoute },
  { method: 'POST', path: '/routes', handler: createRoute },
  { method: 'PUT', path: '/routes/:id', handler: updateRoute },
]
