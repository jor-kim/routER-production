/**
 * Offline smoke: invokes the compiled Lambda handler in-process (no Docker).
 * Run from repo root after: cd infrastructure/api && npm run build
 *
 *   node infrastructure/scripts/smoke-handler.cjs
 */
const path = require('path')
const apiDist = path.join(__dirname, '..', 'api', 'dist', 'index.js')

let handler
try {
  // eslint-disable-next-line import/no-dynamic-require
  handler = require(apiDist).handler
} catch (e) {
  console.error('Build API first: cd infrastructure/api && npm install && npm run build')
  console.error(e.message)
  process.exit(1)
}

const baseEvent = {
  headers: {},
  requestContext: { authorizer: {} },
  body: null,
  isBase64Encoded: false,
}

async function run() {
  const health = await handler({
    ...baseEvent,
    httpMethod: 'GET',
    path: '/health',
  })
  console.log('GET /health ->', health.statusCode, health.body?.slice(0, 120))
  if (health.statusCode !== 200) {
    console.error('FAIL: expected 200 from /health')
    process.exit(1)
  }

  const notFound = await handler({
    ...baseEvent,
    httpMethod: 'GET',
    path: '/no-such-route',
  })
  console.log('GET /no-such-route ->', notFound.statusCode)
  if (notFound.statusCode !== 404) {
    console.error('FAIL: expected 404 for unknown path')
    process.exit(1)
  }

  console.log('OK: handler smoke tests passed')
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
