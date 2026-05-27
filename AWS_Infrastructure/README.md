# routER – Infrastructure

AWS SAM backend for the routER EMS routing application.

## Prerequisites

- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) configured (`aws configure`)
- [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) ≥ 1.100
- Node.js 22.x (for local builds)
- No pre-existing VPC required (the stack creates its own VPC + subnets)

## Quick deploy

```bash
cd infrastructure

# 1. Build the Lambda functions (esbuild, ~10 seconds)
sam build

# 2. First-time deploy – interactive prompts for parameters
sam deploy --guided
```

During guided deploy you'll be asked for:

| Parameter        | Example                              | Notes |
|-----------------|--------------------------------------|-------|
| `AllowedCorsOrigin` | `https://app.router.example`     | Use exact frontend origin in prod |
| `WebAppUrl`      | `https://app.router.example`         | Base URL for web app (used in invite emails) |
| `MobileScheme`   | `routerapp`                          | Deep-link URI scheme for driver invite emails |
| `VpcCidr`        | `10.40.0.0/16`                       | VPC CIDR created by stack |
| `PublicSubnetACidr` | `10.40.0.0/24`                    | Public subnet A |
| `PublicSubnetBCidr` | `10.40.1.0/24`                    | Public subnet B |
| `PrivateAppSubnetACidr` | `10.40.10.0/24`              | Private subnet for Lambda |
| `PrivateDataSubnetBCidr` | `10.40.11.0/24`             | Private subnet for RDS |
| `DBName`         | `router`                             | Postgres database name |
| `DBInstanceClass`| `db.t4g.micro`                       | Smallest Graviton instance |

SAM saves your answers in `samconfig.toml`. After that, redeploy with just:

```bash
sam build && sam deploy
```

## Stack outputs

After deploy, SAM prints:

| Output             | Use in Expo app env var                |
|--------------------|----------------------------------------|
| `ApiBaseUrl`       | `EXPO_PUBLIC_API_URL`                  |
| `CognitoUserPoolId`| `EXPO_PUBLIC_COGNITO_USER_POOL_ID`    |
| `CognitoClientId`  | `EXPO_PUBLIC_COGNITO_CLIENT_ID`       |
| `DBEndpoint`       | For SSH tunnel / bastion access        |
| `DBSecretArn`      | Use with `aws secretsmanager get-secret-value` |
| `VpcId`            | VPC created by stack                    |
| `PrivateSubnetAId` | Lambda private subnet                   |
| `PrivateSubnetBId` | RDS private subnet                      |
| `BastionInstanceId` | EC2 for DB access (when `EnableBastion=true`) |
| `PublicSubnetAId`  | Public subnet A                         |

## Connecting to the database

The RDS instance is **not publicly accessible**. To update the schema or seed data, use **SSM Port Forwarding** (recommended) or log into the **Bastion host** directly.

## Database update workflow (Recommended)

This method allows you to run SQL scripts directly from your local machine against the production database without uploading them to a public repository.

### 1. Prerequisites
- AWS CLI v2 configured on your laptop.
- `psql` installed on your laptop *(Windows users: run `winget install PostgreSQL.PostgreSQL` to get the tools)*.
- The `BastionInstanceId` and `DBEndpoint` from your SAM stack outputs.

### 2. Start the SSM Tunnel
Run this command in a terminal on your laptop to forward your local port 5432 to the RDS instance via the bastion host:

```bash
aws ssm start-session \
  --target <BastionInstanceId> \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters host=<DBEndpoint>,portNumber=5432,localPortNumber=5432
```

> **Note**: `<DBEndpoint>` should be the raw hostname (e.g., `router-prod....rds.amazonaws.com`), **without** an `http://` prefix. Using the shorthand notation above (`host=...,portNumber=...`) avoids JSON parsing errors in PowerShell and Windows command prompt.
*Keep this terminal open while you perform the updates.*

### 3. Apply SQL from your local machine
In a second terminal, run `psql` pointing to `localhost`. You can reference SQL files stored anywhere on your computer (e.g., in this private repository):

**Mac / Linux (Bash):**
```bash
# Get the password from Secrets Manager (or use your password)
export PGPASSWORD=$(aws secretsmanager get-secret-value --secret-id routER-prod-db --query SecretString --output text | jq -r .password)

# Apply schema
psql "host=127.0.0.1 port=5432 dbname=routerDB user=postgres sslmode=require" -v ON_ERROR_STOP=1 -f public-schema/init.sql
psql "host=127.0.0.1 port=5432 dbname=routerDB user=postgres sslmode=require" -v ON_ERROR_STOP=1 -f public-schema/seed.sql
```

**Windows (PowerShell):**
```powershell
cd AWS_Infrastructure

# Get the password and set environment variable natively
$secretJson = aws secretsmanager get-secret-value --secret-id routER-prod-db --query SecretString --output text
$env:PGPASSWORD = ($secretJson | ConvertFrom-Json).password
$env:PGGSSENCMODE = "disable"

# Apply schema (run from AWS_Infrastructure so -f paths resolve)
psql "host=127.0.0.1 port=5432 dbname=routerDB user=postgres sslmode=require" -v ON_ERROR_STOP=1 -f public-schema/init.sql
psql "host=127.0.0.1 port=5432 dbname=routerDB user=postgres sslmode=require" -v ON_ERROR_STOP=1 -f public-schema/seed.sql
```

**Windows helper script (recommended):** from the `AWS_Infrastructure` folder, run `scripts\psql-via-tunnel.ps1`. It loads the password from Secrets Manager, sets `PGGSSENCMODE=disable` (avoids common Windows `psql` failures), resolves paths for `-f`, and finds `psql` if it is not on `PATH`.

```powershell
cd AWS_Infrastructure
$env:ROUTER_DB_SECRET_ID = "routER-prod-db"   # must match the secret Name in your stack (see template DBSecret)

# Interactive
.\scripts\psql-via-tunnel.ps1

# Run a SQL file (path relative to AWS_Infrastructure)
.\scripts\psql-via-tunnel.ps1 -File public-schema\temp.sql
.\scripts\psql-via-tunnel.ps1 -File public-schema\init.sql
```

### Troubleshooting (psql + SSM tunnel)

| Symptom | What to check |
|--------|----------------|
| `connection refused` / `could not connect` | The SSM port-forward session must stay **open** in another terminal. Confirm something is listening: `Test-NetConnection 127.0.0.1 -Port 5432` (PowerShell). |
| Port already in use | Another Postgres may own local `5432`. Change the tunnel to `localPortNumber=5433` and run `.\scripts\psql-via-tunnel.ps1 -Port 5433`. |
| `psql` not found | Install client tools: `winget install PostgreSQL.PostgreSQL`, then reopen the terminal, or use full path `& "C:\Program Files\PostgreSQL\16\bin\psql.exe" ...`. |
| `aws secretsmanager get-secret-value` fails | Use the real secret **Name** in your account: `aws secretsmanager list-secrets --query "SecretList[*].Name" --output text`. It may differ if the stack was customized. |
| Odd auth / GSS errors on Windows | Set `$env:PGGSSENCMODE = "disable"` before `psql` (the helper script does this). |
| `-f` file not found | Run commands from the **`AWS_Infrastructure`** directory, or pass an absolute path to the `.sql` file. |

### 4. Verify
Call **`GET {ApiBaseUrl}/health/database`** — expect `"schemaOk": true` after a successful `init.sql`.

## Emergency Access: Direct Bastion Shell

If you need to run queries directly from a cloud shell (e.g., if you don't have `psql` localy):

**1. Open a shell on the bastion:**
```bash
aws ssm start-session --target <BastionInstanceId>
```

**2. Run psql commands:**
The bastion has `postgresql15` and `awscli` pre-installed via UserData.

For simple one-line queries:
```bash
export PGPASSWORD=$(aws secretsmanager get-secret-value --secret-id routER-prod-db --query SecretString --output text | jq -r .password)
psql "host=<DBEndpoint> port=5432 dbname=routerDB user=postgres sslmode=require" -c "SELECT count(*) FROM hospitals;"
```

For multi-line scripts (like schema updates or `temp.sql`), pasting directly into the `psql` remote shell can often drop characters or prematurely execute. The safest method is to `cd /tmp` and create the file down on the Bastion using `cat` before executing it:

```bash
cd /tmp
export PGPASSWORD=$(aws secretsmanager get-secret-value --secret-id routER-prod-db --query SecretString --output text | jq -r .password)

# Start a file write
cat << 'EOF' > temp_remote.sql
```
*(Paste your SQL code into the terminal here. Once it pastes, hit enter, type `EOF`, and hit enter again).*

```bash
# Execute the newly created file
psql "host=<DBEndpoint> port=5432 dbname=routerDB user=postgres sslmode=require" -v ON_ERROR_STOP=1 -f temp_remote.sql
```

### Route suggestions and analytics (no `canceled` column)


### Security defaults in `prod`

This template is production-only and always enables these controls:

- RDS deletion protection and 30-day backups
- RDS `rds.force_ssl=1` (client uses TLS)
- API Gateway access logs + request tracing
- AWS WAF on API Gateway (managed common rules + per-IP rate limit)
- Private-only RDS (no public endpoint)

## Project structure

```
infrastructure/
├── template.yaml          SAM template (all AWS resources)
├── samconfig.toml         Deploy configuration (generated by --guided)
├── ARCHITECTURE.md        Route mapping, invite lifecycle, design decisions
├── INTEGRATION.md         API integration guide for mobile + web
├── README.md              This file
├── .env.example           Local env vars for reference
├── .gitignore
├── api/
│   ├── package.json       Node dependencies (pg, vitest)
│   ├── tsconfig.json      TypeScript config
│   └── src/
│       ├── handlers/      One file per Lambda function
│       │   ├── auth.ts            Key validation, registration, profile
│       │   ├── hospitals.ts       Hospitals, specialties, diversion, load
│       │   ├── routing.ts         Route lifecycle, ranked suggestions
│       │   ├── shifts.ts          Shift start/end (driver-only create)
│       │   ├── admin.ts           Contracts, invite generation, users, ambulances, telemetry
│       │   └── cognitoTrigger.ts  Cognito CustomMessage – role-aware invite emails
│       ├── lib/           Shared modules
│       │   ├── db.ts      pg Pool singleton
│       │   ├── response.ts JSON + CORS helpers
│       │   ├── auth.ts    Cognito claim extraction + DB user lookup
│       │   └── types.ts   Domain types / enums
│       └── __tests__/     Unit tests (vitest)
│           ├── auth-handler.test.ts
│           ├── shifts-handler.test.ts
│           ├── admin-handler.test.ts
│           ├── response.test.ts
│           └── requiredSchema.test.ts
└── public-schema/
    ├── init.sql           Schema (run once against RDS)
    └── seed.sql           Demo data (optional)
```

## Connecting the Expo app

In your Expo project root, create a `.env` (or set in EAS):

```env
EXPO_PUBLIC_API_URL=https://xxxxxxxx.execute-api.us-east-1.amazonaws.com/dev
EXPO_PUBLIC_COGNITO_USER_POOL_ID=us-east-1_XXXXXXXXX
EXPO_PUBLIC_COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
EXPO_PUBLIC_COGNITO_REGION=us-east-1
```

Then in app code:

```typescript
const API = process.env.EXPO_PUBLIC_API_URL;
const res = await fetch(`${API}/hospitals`, {
  headers: { Authorization: `Bearer ${idToken}` },
});
```

## Validate & test

```bash
# Validate template syntax
sam validate

# Build all functions
sam build

# Local invoke a single function (requires Docker)
sam local invoke AuthFunction --event events/health-get.json
```

## Unit tests (Lambda handlers)

```bash
cd api

# Run unit tests once (vitest; includes shifts, routing, admin, auth, etc.)
npm test

# Watch mode
npm run test:watch
```

Tests cover:
- **Auth handler** – health, key validation (valid/used/invalid/email-bound), registration (email match, max_users, main_contact linkage), profile
- **Shifts handler** – driver-only creation, duplicate shift prevention, active shift query, ownership-based end-shift
- **Admin handler** – contract creation with auto-invite, invite generation (role guards, contract scope, max_users, duplicate check), driver+shift-only telemetry
- **Response helpers** – ok, created, badRequest formatters
- **Schema check** – required public tables validation

## Teardown

```bash
sam delete --stack-name routER-dev
```

> **Warning**: RDS has `DeletionPolicy: Snapshot`, so a final snapshot is created. Delete it manually if you don't need it.

## Future enhancements (out of scope for v1)

- NAT Gateway for external API calls (Google Maps Distance Matrix)
- CI/CD pipeline (GitHub Actions → SAM deploy)
- WebSocket API for real-time ambulance tracking
- Custom domain + Route 53
- Aurora Serverless v2 for auto-scaling
