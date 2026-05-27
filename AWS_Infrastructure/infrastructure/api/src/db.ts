import { Pool, QueryResult } from 'pg'
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager'

let pool: Pool | null = null

interface DBSecret {
  username: string
  password: string
  host?: string
  port?: string
  dbname?: string
}

async function getPool(): Promise<Pool> {
  if (pool) return pool

  let password: string | undefined
  let host = process.env.DB_HOST
  let port = process.env.DB_PORT || '5432'
  let dbname = process.env.DB_NAME
  let user = 'postgres'

  const secretArn = process.env.DB_SECRET_ARN
  if (secretArn) {
    const sm = new SecretsManagerClient({})
    const resp = await sm.send(new GetSecretValueCommand({ SecretId: secretArn }))
    if (resp.SecretString) {
      const secret: DBSecret = JSON.parse(resp.SecretString)
      password = secret.password
      user = secret.username || user
      if (secret.host) host = secret.host
      if (secret.port) port = secret.port
      if (secret.dbname) dbname = secret.dbname
    }
  }

  pool = new Pool({
    host,
    port: parseInt(port, 10),
    database: dbname,
    user,
    password,
    max: 5,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 10_000,
  })

  return pool
}

export async function query<T extends Record<string, any> = any>(
  text: string,
  params?: any[],
): Promise<QueryResult<T>> {
  const p = await getPool()
  return p.query<T>(text, params)
}
