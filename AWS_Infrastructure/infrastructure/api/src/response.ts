import { APIGatewayProxyResult } from 'aws-lambda'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://www.routerems.com',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Amz-Date,X-Api-Key',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
}

export function ok(body: any, statusCode = 200): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    body: JSON.stringify(body),
  }
}

export function created(body: any): APIGatewayProxyResult {
  return ok(body, 201)
}

export function noContent(): APIGatewayProxyResult {
  return { statusCode: 204, headers: CORS_HEADERS, body: '' }
}

export function badRequest(message: string): APIGatewayProxyResult {
  return ok({ error: message }, 400)
}

export function unauthorized(message = 'Unauthorized'): APIGatewayProxyResult {
  return ok({ error: message }, 401)
}

export function forbidden(message = 'Forbidden'): APIGatewayProxyResult {
  return ok({ error: message }, 403)
}

export function notFound(message = 'Not found'): APIGatewayProxyResult {
  return ok({ error: message }, 404)
}

export function conflict(message: string): APIGatewayProxyResult {
  return ok({ error: message }, 409)
}

export function serverError(message = 'Internal server error'): APIGatewayProxyResult {
  return ok({ error: message }, 500)
}

export function cors(): APIGatewayProxyResult {
  return { statusCode: 204, headers: CORS_HEADERS, body: '' }
}
