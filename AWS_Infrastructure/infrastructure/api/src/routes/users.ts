import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, badRequest, notFound, forbidden, serverError } from '../response'
import { requireAuth, requireRole, parseBody, getQueryParam } from '../types'

async function getMe(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    const result = await query(
      `SELECT user_id, name, email, user_type, generated_key, contract_id, created_at
       FROM users WHERE user_id = $1`,
      [auth.sub],
    )
    if (result.rows.length === 0) return notFound('User not found')
    return ok({ user: result.rows[0] })
  } catch (err) {
    console.error('getMe error:', err)
    return serverError()
  }
}

async function listUsers(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    const contractId = getQueryParam(event, 'contract_id')
    const userType = getQueryParam(event, 'user_type')

    let sql = `SELECT user_id, name, email, user_type, contract_id, created_at FROM users WHERE 1=1`
    const params: any[] = []

    if (auth.userType === 'manager') {
      params.push(auth.contractId)
      sql += ` AND contract_id = $${params.length}`
    } else if (auth.userType !== 'admin') {
      return forbidden()
    }

    if (contractId && auth.userType === 'admin') {
      params.push(contractId)
      sql += ` AND contract_id = $${params.length}`
    }

    if (userType) {
      params.push(userType)
      sql += ` AND user_type = $${params.length}::user_type`
    }

    sql += ` ORDER BY created_at DESC`
    const result = await query(sql, params)
    return ok({ users: result.rows, count: result.rows.length })
  } catch (err) {
    console.error('listUsers error:', err)
    return serverError()
  }
}

async function getUser(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT user_id, name, email, user_type, contract_id, created_at
       FROM users WHERE user_id = $1`,
      [params.id],
    )
    if (result.rows.length === 0) return notFound('User not found')
    return ok({ user: result.rows[0] })
  } catch (err) {
    console.error('getUser error:', err)
    return serverError()
  }
}

async function updateUser(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    if (auth.sub !== params.id && auth.userType !== 'admin') {
      return forbidden('Can only update your own profile')
    }

    const body = parseBody<{ name?: string; email?: string }>(event)
    const sets: string[] = []
    const values: any[] = []

    if (body.name) {
      values.push(body.name)
      sets.push(`name = $${values.length}`)
    }

    if (sets.length === 0) return badRequest('No fields to update')

    values.push(params.id)
    const result = await query(
      `UPDATE users SET ${sets.join(', ')} WHERE user_id = $${values.length}
       RETURNING user_id, name, email, user_type, contract_id, created_at`,
      values,
    )
    if (result.rows.length === 0) return notFound('User not found')
    return ok({ user: result.rows[0] })
  } catch (err) {
    console.error('updateUser error:', err)
    return serverError()
  }
}

async function deleteUser(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin')
    const result = await query(`DELETE FROM users WHERE user_id = $1 RETURNING user_id`, [params.id])
    if (result.rows.length === 0) return notFound('User not found')
    return ok({ message: 'User deleted' })
  } catch (err) {
    console.error('deleteUser error:', err)
    return serverError()
  }
}

export const userRoutes: Route[] = [
  { method: 'GET', path: '/users/me', handler: getMe },
  { method: 'GET', path: '/users', handler: listUsers },
  { method: 'GET', path: '/users/:id', handler: getUser },
  { method: 'PUT', path: '/users/:id', handler: updateUser },
  { method: 'DELETE', path: '/users/:id', handler: deleteUser },
]
