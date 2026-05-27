import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, created, badRequest, notFound, serverError } from '../response'
import { requireAuth, requireRole, parseBody, getQueryParam } from '../types'

async function listAmbulances(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    const contractFilter = getQueryParam(event, 'contract_id')

    let sql = `
      SELECT ambulance_id, contract_id, vehicle_number, status,
             ST_Y(current_location::geometry) AS lat,
             ST_X(current_location::geometry) AS long,
             last_update, created_at
      FROM ambulances WHERE 1=1`

    const values: any[] = []

    if (auth.userType === 'manager' || auth.userType === 'driver') {
      values.push(auth.contractId)
      sql += ` AND contract_id = $${values.length}`
    } else if (contractFilter && auth.userType === 'admin') {
      values.push(contractFilter)
      sql += ` AND contract_id = $${values.length}`
    }

    sql += ` ORDER BY vehicle_number`
    const result = await query(sql, values)
    return ok({ ambulances: result.rows, count: result.rows.length })
  } catch (err) {
    console.error('listAmbulances error:', err)
    return serverError()
  }
}

async function getAmbulance(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT ambulance_id, contract_id, vehicle_number, status,
              ST_Y(current_location::geometry) AS lat,
              ST_X(current_location::geometry) AS long,
              last_update, created_at
       FROM ambulances WHERE ambulance_id = $1`,
      [params.id],
    )
    if (result.rows.length === 0) return notFound('Ambulance not found')
    return ok({ ambulance: result.rows[0] })
  } catch (err) {
    console.error('getAmbulance error:', err)
    return serverError()
  }
}

async function createAmbulance(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin', 'manager')
    const body = parseBody<{
      contract_id: string
      vehicle_number: string
    }>(event)

    if (!body.contract_id || !body.vehicle_number) {
      return badRequest('contract_id and vehicle_number are required')
    }

    const result = await query(
      `INSERT INTO ambulances (contract_id, vehicle_number)
       VALUES ($1, $2) RETURNING *`,
      [body.contract_id, body.vehicle_number],
    )
    return created({ ambulance: result.rows[0] })
  } catch (err) {
    console.error('createAmbulance error:', err)
    return serverError()
  }
}

async function updateAmbulance(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const body = parseBody<{
      status?: string
      lat?: number
      long?: number
      vehicle_number?: string
    }>(event)

    const sets: string[] = ['last_update = now()']
    const values: any[] = []

    if (body.status !== undefined) {
      values.push(body.status)
      sets.push(`status = $${values.length}`)
    }
    if (body.vehicle_number !== undefined) {
      values.push(body.vehicle_number)
      sets.push(`vehicle_number = $${values.length}`)
    }
    if (body.lat != null && body.long != null) {
      values.push(body.long, body.lat)
      sets.push(`current_location = ST_SetSRID(ST_Point($${values.length - 1}, $${values.length}), 4326)`)
    }

    values.push(params.id)
    const result = await query(
      `UPDATE ambulances SET ${sets.join(', ')} WHERE ambulance_id = $${values.length}
       RETURNING ambulance_id, contract_id, vehicle_number, status, last_update`,
      values,
    )
    if (result.rows.length === 0) return notFound('Ambulance not found')
    return ok({ ambulance: result.rows[0] })
  } catch (err) {
    console.error('updateAmbulance error:', err)
    return serverError()
  }
}

export const ambulanceRoutes: Route[] = [
  { method: 'GET', path: '/ambulances', handler: listAmbulances },
  { method: 'GET', path: '/ambulances/:id', handler: getAmbulance },
  { method: 'POST', path: '/ambulances', handler: createAmbulance },
  { method: 'PUT', path: '/ambulances/:id', handler: updateAmbulance },
]
