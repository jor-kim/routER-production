import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, created, badRequest, serverError } from '../response'
import { requireAuth, parseBody, getQueryParam } from '../types'

async function recordTelemetry(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const body = parseBody<{
      ambulance_id: string
      lat: number
      long: number
    }>(event)

    if (!body.ambulance_id || body.lat == null || body.long == null) {
      return badRequest('ambulance_id, lat, and long are required')
    }

    const result = await query(
      `INSERT INTO ambulance_telemetry (ambulance_id, location, recorded_at)
       VALUES ($1, ST_SetSRID(ST_Point($2, $3), 4326), now())
       RETURNING telemetry_id, ambulance_id, recorded_at`,
      [body.ambulance_id, body.long, body.lat],
    )

    await query(
      `UPDATE ambulances
       SET current_location = ST_SetSRID(ST_Point($1, $2), 4326), last_update = now()
       WHERE ambulance_id = $3`,
      [body.long, body.lat, body.ambulance_id],
    )

    return created({ telemetry: result.rows[0] })
  } catch (err) {
    console.error('recordTelemetry error:', err)
    return serverError()
  }
}

async function getTelemetryHistory(
  event: APIGatewayProxyEvent,
  params: Record<string, string>,
): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const limit = parseInt(getQueryParam(event, 'limit') || '100', 10)
    const since = getQueryParam(event, 'since')

    let sql = `
      SELECT telemetry_id,
             ST_Y(location::geometry) AS lat,
             ST_X(location::geometry) AS long,
             recorded_at
      FROM ambulance_telemetry
      WHERE ambulance_id = $1`

    const values: any[] = [params.ambulanceId]

    if (since) {
      values.push(since)
      sql += ` AND recorded_at >= $${values.length}::timestamp`
    }

    sql += ` ORDER BY recorded_at DESC LIMIT $${values.length + 1}`
    values.push(limit)

    const result = await query(sql, values)
    return ok({ telemetry: result.rows, ambulance_id: params.ambulanceId, count: result.rows.length })
  } catch (err) {
    console.error('getTelemetryHistory error:', err)
    return serverError()
  }
}

export const telemetryRoutes: Route[] = [
  { method: 'POST', path: '/telemetry', handler: recordTelemetry },
  { method: 'GET', path: '/telemetry/:ambulanceId', handler: getTelemetryHistory },
]
