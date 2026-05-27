import type { APIGatewayProxyResult } from "aws-lambda";

const DEFAULT_ORIGIN = "https://www.routerems.com";
const ALLOWED_ORIGINS = (process.env.CORS_ALLOWED_ORIGINS ?? DEFAULT_ORIGIN)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function resolveOrigin(requestOrigin?: string): string {
  if (requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin)) return requestOrigin;
  return ALLOWED_ORIGINS[0] ?? DEFAULT_ORIGIN;
}

function buildCorsHeaders(requestOrigin?: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveOrigin(requestOrigin),
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Vary": "Origin",
  };
}

const CORS_HEADERS = buildCorsHeaders();

export function ok(body: unknown, statusCode = 200): APIGatewayProxyResult {
  return { statusCode, headers: CORS_HEADERS, body: JSON.stringify(body) };
}

export function created(body: unknown): APIGatewayProxyResult {
  return ok(body, 201);
}

export function noContent(): APIGatewayProxyResult {
  return { statusCode: 204, headers: CORS_HEADERS, body: "" };
}

export function badRequest(message: string): APIGatewayProxyResult {
  return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: message }) };
}

export function unauthorized(message = "Unauthorized"): APIGatewayProxyResult {
  return { statusCode: 401, headers: CORS_HEADERS, body: JSON.stringify({ error: message }) };
}

export function forbidden(message = "Forbidden"): APIGatewayProxyResult {
  return { statusCode: 403, headers: CORS_HEADERS, body: JSON.stringify({ error: message }) };
}

export function notFound(message = "Not found"): APIGatewayProxyResult {
  return { statusCode: 404, headers: CORS_HEADERS, body: JSON.stringify({ error: message }) };
}

export function serverError(message = "Internal server error"): APIGatewayProxyResult {
  return { statusCode: 500, headers: CORS_HEADERS, body: JSON.stringify({ error: message }) };
}

export function corsOptions(): APIGatewayProxyResult {
  return { statusCode: 200, headers: CORS_HEADERS, body: "" };
}

export function withCorsForOrigin(
  result: APIGatewayProxyResult,
  requestOrigin?: string,
): APIGatewayProxyResult {
  return {
    ...result,
    headers: {
      ...result.headers,
      ...buildCorsHeaders(requestOrigin),
    },
  };
}
