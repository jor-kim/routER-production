import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, created, badRequest, notFound, conflict, serverError } from '../response'
import { requireAuth, parseBody, getQueryParam } from '../types'

async function listShifts(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    const userId = getQueryParam(event, 'user_id') || auth.sub

    const result = await query(
      `SELECT shift_id, user_id, start_time, end_time
       FROM shifts
       WHERE user_id = $1
       ORDER BY start_time DESC
       LIMIT 50`,
      [userId],
    )
    return ok({ shifts: result.rows, count: result.rows.length })
  } catch (err) {
    console.error('listShifts error:', err)
    return serverError()
  }
}

async function getActiveShift(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    const result = await query(
      `SELECT shift_id, user_id, start_time, end_time
       FROM shifts
       WHERE user_id = $1 AND end_time IS NULL
       ORDER BY start_time DESC
       LIMIT 1`,
      [auth.sub],
    )

    if (result.rows.length === 0) {
      return ok({ shift: null })
    }
    return ok({ shift: result.rows[0] })
  } catch (err) {
    console.error('getActiveShift error:', err)
    return serverError()
  }
}

async function startShift(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)

    const active = await query(
      `SELECT shift_id FROM shifts WHERE user_id = $1 AND end_time IS NULL`,
      [auth.sub],
    )
    if (active.rows.length > 0) {
      return conflict('You already have an active shift')
    }

    const result = await query(
      `INSERT INTO shifts (user_id, start_time)
       VALUES ($1, now())
       RETURNING shift_id, user_id, start_time, end_time`,
      [auth.sub],
    )
    return created({ shift: result.rows[0] })
  } catch (err) {
    console.error('startShift error:', err)
    return serverError()
  }
}

async function endShift(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `UPDATE shifts SET end_time = now()
       WHERE shift_id = $1 AND end_time IS NULL
       RETURNING shift_id, user_id, start_time, end_time`,
      [params.id],
    )
    if (result.rows.length === 0) return notFound('Active shift not found')
    return ok({ shift: result.rows[0] })
  } catch (err) {
    console.error('endShift error:', err)
    return serverError()
  }
}

export const shiftRoutes: Route[] = [
  { method: 'GET', path: '/shifts/active', handler: getActiveShift },
  { method: 'GET', path: '/shifts', handler: listShifts },
  { method: 'POST', path: '/shifts', handler: startShift },
  { method: 'PUT', path: '/shifts/:id/end', handler: endShift },
]
