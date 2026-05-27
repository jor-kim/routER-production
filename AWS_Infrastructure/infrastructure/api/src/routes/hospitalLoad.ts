import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, serverError } from '../response'
import { requireAuth } from '../types'

/** Load rows from active routes (replaces hospital_load_balance). */
async function getLoadForHospital(
  event: APIGatewayProxyEvent,
  params: Record<string, string>,
): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT r.route_id,
              s.user_id,
              u.name AS user_name,
              CASE
                WHEN r.end_travel_time IS NULL THEN 'En route'
                ELSE 'At hospital'
              END AS movement_status,
              r.end_travel_time AS arrival_time
       FROM routes r
       JOIN shifts s ON s.shift_id = r.shift_id
       JOIN users u ON u.user_id = s.user_id
       WHERE r.navigating_to_hospital_id = $1
         AND r.dropped_off_patient_time IS NULL
       ORDER BY r.start_travel_time`,
      [params.hospitalId],
    )
    return ok({ load: result.rows, hospital_id: params.hospitalId, count: result.rows.length })
  } catch (err) {
    console.error('getLoadForHospital error:', err)
    return serverError()
  }
}

export const hospitalLoadRoutes: Route[] = [
  { method: 'GET', path: '/hospital-load/:hospitalId', handler: getLoadForHospital },
]
