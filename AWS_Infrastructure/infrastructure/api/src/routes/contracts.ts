import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, created, badRequest, notFound, serverError } from '../response'
import { requireRole, requireAuth, parseBody } from '../types'
import crypto from 'crypto'

function generateKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const part = () =>
    Array.from({ length: 4 }, () => chars[crypto.randomInt(chars.length)]).join('')
  return `${part()}-${part()}`
}

async function listContracts(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    let result
    if (auth.userType === 'admin') {
      result = await query(
        `SELECT contract_id, agency_name, price_per_ambulance, start_date, end_date,
                max_users, current_num_users, main_contact_user_id, logo_s3_key, created_at
         FROM contracts ORDER BY created_at DESC`,
      )
    } else {
      result = await query(
        `SELECT contract_id, agency_name, price_per_ambulance, start_date, end_date,
                max_users, current_num_users, main_contact_user_id, logo_s3_key, created_at
         FROM contracts WHERE contract_id = $1`,
        [auth.contractId],
      )
    }
    return ok({ contracts: result.rows, count: result.rows.length })
  } catch (err) {
    console.error('listContracts error:', err)
    return serverError()
  }
}

async function getContract(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT contract_id, agency_name, price_per_ambulance, start_date, end_date,
              max_users, current_num_users, generated_keys, main_contact_user_id,
              logo_s3_key, created_at
       FROM contracts WHERE contract_id = $1`,
      [params.id],
    )
    if (result.rows.length === 0) return notFound('Contract not found')

    const contract = result.rows[0]
    const cdnUrl = process.env.ASSETS_CDN_URL
    if (contract.logo_s3_key && cdnUrl) {
      contract.logo_url = `${cdnUrl}/${contract.logo_s3_key}`
    }
    return ok({ contract })
  } catch (err) {
    console.error('getContract error:', err)
    return serverError()
  }
}

async function createContract(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin')
    const body = parseBody<{
      agency_name: string
      price_per_ambulance?: number
      start_date?: string
      end_date?: string
      max_users?: number
      main_contact_user_id?: string
    }>(event)

    if (!body.agency_name) return badRequest('agency_name is required')

    const result = await query(
      `INSERT INTO contracts (agency_name, price_per_ambulance, start_date, end_date, max_users, main_contact_user_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        body.agency_name,
        body.price_per_ambulance ?? null,
        body.start_date ?? null,
        body.end_date ?? null,
        body.max_users ?? 10,
        body.main_contact_user_id ?? null,
      ],
    )
    return created({ contract: result.rows[0] })
  } catch (err) {
    console.error('createContract error:', err)
    return serverError()
  }
}

async function updateContract(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin', 'manager')
    const body = parseBody<Record<string, any>>(event)
    const allowed = ['agency_name', 'price_per_ambulance', 'start_date', 'end_date', 'max_users', 'main_contact_user_id', 'logo_s3_key']
    const sets: string[] = []
    const values: any[] = []

    for (const key of allowed) {
      if (body[key] !== undefined) {
        values.push(body[key])
        sets.push(`${key} = $${values.length}`)
      }
    }
    if (sets.length === 0) return badRequest('No fields to update')

    values.push(params.id)
    const result = await query(
      `UPDATE contracts SET ${sets.join(', ')} WHERE contract_id = $${values.length} RETURNING *`,
      values,
    )
    if (result.rows.length === 0) return notFound('Contract not found')
    return ok({ contract: result.rows[0] })
  } catch (err) {
    console.error('updateContract error:', err)
    return serverError()
  }
}

async function deleteContract(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin')
    const result = await query(
      `DELETE FROM contracts WHERE contract_id = $1 RETURNING contract_id`,
      [params.id],
    )
    if (result.rows.length === 0) return notFound('Contract not found')
    return ok({ message: 'Contract deleted' })
  } catch (err) {
    console.error('deleteContract error:', err)
    return serverError()
  }
}

async function generateKeys(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin', 'manager')
    const body = parseBody<{ count: number; user_type: string }>(event)

    if (!body.count || body.count < 1 || body.count > 100) {
      return badRequest('count must be between 1 and 100')
    }

    const validTypes = ['admin', 'manager', 'driver', 'hospital']
    if (!validTypes.includes(body.user_type)) {
      return badRequest(`user_type must be one of: ${validTypes.join(', ')}`)
    }

    const newKeys = Array.from({ length: body.count }, () => ({
      key: generateKey(),
      user_type: body.user_type,
      is_used: false,
      created_at: new Date().toISOString(),
    }))

    const result = await query(
      `UPDATE contracts
       SET generated_keys = COALESCE(generated_keys, '[]'::jsonb) || $1::jsonb
       WHERE contract_id = $2
       RETURNING contract_id, generated_keys`,
      [JSON.stringify(newKeys), params.id],
    )

    if (result.rows.length === 0) return notFound('Contract not found')
    return ok({ keys: newKeys, contract_id: params.id })
  } catch (err) {
    console.error('generateKeys error:', err)
    return serverError()
  }
}

export const contractRoutes: Route[] = [
  { method: 'GET', path: '/contracts', handler: listContracts },
  { method: 'GET', path: '/contracts/:id', handler: getContract },
  { method: 'POST', path: '/contracts', handler: createContract },
  { method: 'PUT', path: '/contracts/:id', handler: updateContract },
  { method: 'DELETE', path: '/contracts/:id', handler: deleteContract },
  { method: 'POST', path: '/contracts/:id/generate-keys', handler: generateKeys },
]
