import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, created, badRequest, unauthorized, serverError } from '../response'
import { parseBody } from '../types'
import {
  createCognitoUser,
  setUserPassword,
  authenticateUser,
  refreshTokens,
} from '../auth/cognito'

async function signup(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const { email, password, name, signupKey } = parseBody<{
      email: string
      password: string
      name: string
      signupKey: string
    }>(event)

    if (!email || !password || !name || !signupKey) {
      return badRequest('email, password, name, and signupKey are required')
    }

    const keyResult = await query(
      `SELECT c.contract_id, c.agency_name, c.max_users, c.current_num_users,
              key_entry->>'user_type' AS key_user_type,
              key_entry->>'is_used' AS key_is_used
       FROM contracts c,
            jsonb_array_elements(c.generated_keys) AS key_entry
       WHERE key_entry->>'key' = $1`,
      [signupKey],
    )

    if (keyResult.rows.length === 0) {
      return badRequest('Invalid signup key')
    }

    const keyRow = keyResult.rows[0]
    if (keyRow.key_is_used === 'true') {
      return badRequest('Signup key has already been used')
    }
    if (keyRow.current_num_users >= keyRow.max_users) {
      return badRequest('Contract has reached maximum users')
    }

    const userType = keyRow.key_user_type || 'driver'
    const contractId = keyRow.contract_id

    const sub = await createCognitoUser(email, name, 'Temp1234!', {
      user_type: userType,
      contract_id: contractId,
    })
    await setUserPassword(email, password)

    await query(
      `INSERT INTO users (user_id, name, email, user_type, generated_key, contract_id)
       VALUES ($1, $2, $3, $4::user_type, $5, $6)`,
      [sub, name, email, userType, signupKey, contractId],
    )

    await query(
      `UPDATE contracts
       SET generated_keys = (
         SELECT jsonb_agg(
           CASE WHEN elem->>'key' = $1
                THEN jsonb_set(elem, '{is_used}', 'true')
                ELSE elem
           END
         )
         FROM jsonb_array_elements(generated_keys) AS elem
       ),
       current_num_users = current_num_users + 1
       WHERE contract_id = $2`,
      [signupKey, contractId],
    )

    const tokens = await authenticateUser(email, password)

    return created({
      user: { userId: sub, name, email, userType, contractId },
      tokens,
    })
  } catch (err: any) {
    console.error('Signup error:', err)
    if (err.name === 'UsernameExistsException') {
      return badRequest('An account with this email already exists')
    }
    return serverError('Signup failed')
  }
}

async function login(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const { email, password } = parseBody<{ email: string; password: string }>(event)

    if (!email || !password) {
      return badRequest('email and password are required')
    }

    const tokens = await authenticateUser(email, password)

    const userResult = await query(
      `SELECT user_id, name, email, user_type, contract_id, created_at
       FROM users WHERE email = $1`,
      [email],
    )

    const user = userResult.rows[0] || null

    return ok({ user, tokens })
  } catch (err: any) {
    console.error('Login error:', err)
    if (err.name === 'NotAuthorizedException' || err.name === 'UserNotFoundException') {
      return unauthorized('Invalid email or password')
    }
    return serverError('Login failed')
  }
}

async function refresh(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const { refreshToken } = parseBody<{ refreshToken: string }>(event)
    if (!refreshToken) return badRequest('refreshToken is required')

    const tokens = await refreshTokens(refreshToken)
    return ok({ tokens })
  } catch (err) {
    console.error('Refresh error:', err)
    return unauthorized('Token refresh failed')
  }
}

export const authRoutes: Route[] = [
  { method: 'POST', path: '/auth/signup', handler: signup },
  { method: 'POST', path: '/auth/login', handler: login },
  { method: 'POST', path: '/auth/refresh', handler: refresh },
]
