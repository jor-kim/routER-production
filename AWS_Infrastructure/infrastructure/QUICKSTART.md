# RoutER Quick Start

## Deploy in 3 steps

```bash
# 1. Build the Lambda
cd infrastructure/api && npm install && npm run build && cd ..

# 2. Build + deploy the SAM stack
export DB_PASSWORD='ChooseAStrongPassword1!'
sam build && sam deploy \
  --stack-name router-stack-dev \
  --parameter-overrides Environment=dev DBPassword=$DB_PASSWORD \
  --capabilities CAPABILITY_NAMED_IAM \
  --no-confirm-changeset

# 3. Initialize the database (via SSM tunnel)
# In Terminal 1:
aws ssm start-session --target <BastionInstanceId> --document-name AWS-StartPortForwardingSessionToRemoteHost --parameters "{\"host\":[\"<DBEndpoint>\"],\"portNumber\":[\"5432\"],\"localPortNumber\":[\"5432\"]}"

# In Terminal 2:
psql "host=127.0.0.1 port=5432 dbname=routerDB user=postgres sslmode=require" -v ON_ERROR_STOP=1 -f public-schema/init.sql
psql "host=127.0.0.1 port=5432 dbname=routerDB user=postgres sslmode=require" -v ON_ERROR_STOP=1 -f public-schema/seed.sql
```

## Test it

```bash
# Health check (no auth)
curl https://<ApiEndpoint>/health

# Sign up with a demo key
curl -X POST https://<ApiEndpoint>/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Test1234!","name":"Test User","signupKey":"DEMO-KEY-2025"}'

# Log in
curl -X POST https://<ApiEndpoint>/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Test1234!"}'

# List hospitals (use idToken from login response)
curl https://<ApiEndpoint>/hospitals \
  -H "Authorization: <idToken>"
```

See [INTEGRATION.md](INTEGRATION.md) for the full endpoint reference.

## Validate / build / smoke (local machine)

```bash
cd infrastructure
sam validate --template template.yaml --region us-east-1
cd api && npm install && npm run build && cd ..
sam build --template template.yaml
cd ..   # back to repo root
node infrastructure/scripts/smoke-handler.cjs
```

**After deploy** — set `API_BASE_URL` to the stack `ApiEndpoint` (include the stage path, e.g. `.../dev`):

```bash
export API_BASE_URL="https://xxxx.execute-api.us-east-1.amazonaws.com/dev"
./infrastructure/scripts/smoke-remote.sh
```

**Wire the apps**

- **Expo (repo root):** `EXPO_PUBLIC_API_URL` and optional `EXPO_PUBLIC_ASSETS_CDN_URL` — see [INTEGRATION.md](INTEGRATION.md).
- **Web wireframe (`PreviousAppExampleResources/`):** `VITE_API_URL` and `VITE_ASSETS_CDN_URL` — see [INTEGRATION.md](INTEGRATION.md).
