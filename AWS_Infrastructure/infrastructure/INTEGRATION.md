# RoutER API Integration Guide

## Stack Outputs

After deploying, retrieve connection details from the CloudFormation stack outputs:

```bash
aws cloudformation describe-stacks \
  --stack-name router-stack-dev \
  --query "Stacks[0].Outputs" \
  --output table
```

Key outputs:
- **ApiBaseUrl** – Base URL for all API calls
- **CognitoUserPoolId** – For Cognito SDK configuration
- **CognitoClientId** – For Cognito SDK configuration

## Invite Lifecycle (end-to-end)

### 1. Admin creates a contract

```
POST {ApiBaseUrl}/contracts
Authorization: {adminIdToken}
Content-Type: application/json

{
  "agencyName": "Metro EMS",
  "mainContactEmail": "manager@metroems.com",
  "maxUsers": 20,
  "pricePerAmbulance": 150,
  "startDate": "2026-04-01",
  "endDate": "2027-03-31"
}
```

Response includes:
- `contract` – the full contract record
- `inviteKey` – auto-generated key bound to the manager email
- `inviteEmail` – the email that must be used to register with this key

A **Cognito CustomMessage trigger** sends the manager an email with a link to the web signup page, pre-filling the key and email.

### 2. Manager signs up using the invite link

The manager clicks the link (e.g. `https://web-app/signup?key=XXXX&email=manager@metroems.com`), which pre-fills the signup form.

Registration flow:
1. `POST /auth/validate-key` – confirms the key is valid and unused
2. Cognito sign-up (email + password)
3. Cognito sign-in → receive tokens
4. `POST /auth/register` – creates the DB user, marks the key as used, sets `main_contact_user_id` on the contract

### 3. Manager invites users

```
POST {ApiBaseUrl}/contracts/{contractId}/invite
Authorization: {managerIdToken}
Content-Type: application/json

{
  "email": "driver@metroems.com",
  "userType": "driver"
}
```

- `userType` must be `"driver"` or `"manager"`
- A new invite key is generated and bound to the specified email
- The Cognito trigger sends the invite email with a role-appropriate link:
  - **Driver** → `routerapp://signup?key=XXXX&email=driver@metroems.com` (mobile deep link)
  - **Manager** → `https://web-app/signup?key=XXXX&email=mgr2@metroems.com` (web link)

### 4. Invitee signs up

Same flow as step 2. `POST /auth/register` enforces:
- The Cognito email must match the invite's bound email
- The key must be unused (single-use)
- The contract must not have reached `max_users`

## Authentication Flow

### Sign Up (invite key required)

1. `POST /auth/validate-key` (public, no auth) – body: `{ "key": "XXXX" }`
2. Cognito SDK sign-up (email + password)
3. Cognito SDK sign-in → receive `idToken`, `accessToken`, `refreshToken`
4. `POST /auth/register` (protected) – body: `{ "key": "XXXX", "name": "Jane Driver" }`

### Log In

Cognito SDK sign-in (email + password) → receive tokens, then `GET /auth/me` to fetch the DB user profile.

### Using Tokens

All protected endpoints require the Cognito ID token in the `Authorization` header:

```
Authorization: {idToken}
```

API Gateway validates the JWT automatically. The Lambda receives user claims (sub, email) from the authorizer, then looks up the full user role from the DB via `cognito_sub`.

### Token Refresh

Use the Cognito SDK `REFRESH_TOKEN_AUTH` flow with the stored `refreshToken`. The mobile app's `authFetch()` handles this automatically on 401 responses.

## Shift & Telemetry Flow

### Start a shift (driver only)

```
POST {ApiBaseUrl}/shifts
Authorization: {driverIdToken}
```

Only drivers can start shifts. A driver may only have one active (un-ended) shift at a time.

### Check for active shift

```
GET {ApiBaseUrl}/shifts/active
Authorization: {driverIdToken}
```

Returns the currently active shift or 404 if none.

### Send telemetry (driver + active shift only)

```
POST {ApiBaseUrl}/ambulances/{ambulanceId}/telemetry
Authorization: {driverIdToken}
Content-Type: application/json

{ "lat": 33.7555, "lng": -84.3923 }
```

The backend rejects telemetry from:
- Non-driver users
- Drivers without an active shift

The mobile app sends pings every 30 seconds while the driver is on shift.

### End a shift

```
PUT {ApiBaseUrl}/shifts/{shiftId}
Authorization: {driverIdToken}
Content-Type: application/json

{ "endTime": "2026-03-30T18:00:00Z" }
```

The shift owner, their contract manager, or an admin can end a shift. Omitting `endTime` uses `now()`.

## React Native / Expo Integration

### Environment Setup

Create `.env` in the mobile app root:

```bash
EXPO_PUBLIC_API_URL=https://xxxxxxxx.execute-api.us-east-1.amazonaws.com/prod
EXPO_PUBLIC_COGNITO_USER_POOL_ID=us-east-1_XXXXXXXXX
EXPO_PUBLIC_COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
EXPO_PUBLIC_COGNITO_REGION=us-east-1
```

Restart the dev server after changing `.env` (`npx expo start -c` to clear cache).

### Deep Linking

The mobile app uses the `routerapp://` URI scheme for deep links. Driver invite links open the app's signup screen with key and email pre-filled:

```
routerapp://signup?key=XXXX&email=driver@example.com
```

This is configured in `app.json` (`"scheme": "routerapp"`) and handled by React Navigation's linking configuration in `RootNavigator.tsx`.

### Auth header format

API Gateway's Cognito authorizer expects the JWT ID token in the `Authorization` header (no `Bearer` prefix by default):

```
Authorization: <idToken>
```

### Mapping backend `user_type` to the mobile app

| API `user_type` | Mobile `UserType` |
|-----------------|-------------------|
| admin           | 0                 |
| manager         | 1                 |
| driver          | 2                 |
| hospital        | 3                 |

## Web App (Vite)

### Environment Setup

Add `.env.local` in `Web_React_App/`:

```bash
VITE_API_URL=https://YOUR_API_ID.execute-api.us-east-1.amazonaws.com/prod
```

In code:

```typescript
const apiBase = import.meta.env.VITE_API_URL ?? ''
```

### CORS

The SAM template enables CORS for browser calls. Set `AllowedCorsOrigin` to your web app's origin during deploy.

## API Endpoints (deployed routes)

### Auth (public – no token required)

| Method | Path                | Description                              |
|--------|---------------------|------------------------------------------|
| GET    | `/health`           | Health check                             |
| GET    | `/health/database`  | Schema check                             |
| POST   | `/auth/validate-key`| Validate invite key; returns bound email |

### Auth (protected)

| Method | Path             | Description                                      |
|--------|------------------|--------------------------------------------------|
| POST   | `/auth/register` | Register DB user (enforces email match, max_users)|
| GET    | `/auth/me`       | Current user profile                             |

### Contracts

| Method | Path                        | Description                                   |
|--------|-----------------------------|-----------------------------------------------|
| GET    | `/contracts`                | List contracts                                |
| POST   | `/contracts`                | Create contract + manager invite (admin only) |
| GET    | `/contracts/{id}`           | Get contract details                          |
| PUT    | `/contracts/{id}`           | Update contract (admin only)                  |
| POST   | `/contracts/{id}/invite`    | Invite user to contract (admin/manager)       |

### Users

| Method | Path          | Description                       |
|--------|---------------|-----------------------------------|
| GET    | `/users`      | List users (scoped by role)       |
| GET    | `/users/{id}` | Get user (scoped by contract)     |

### Hospitals

| Method | Path                                  | Description                      |
|--------|---------------------------------------|----------------------------------|
| GET    | `/hospitals`                          | List all hospitals               |
| GET    | `/hospitals/nearby?lat=&lng=&radius=` | Nearby hospitals (PostGIS)       |
| GET    | `/hospitals/{id}`                     | Hospital detail                  |
| GET    | `/hospitals/{id}/specialties`         | Specialties + diversion status   |
| PUT    | `/hospitals/{id}/specialties/{key}`   | Update diversion / level         |
| GET    | `/hospitals/{id}/load`                | Current load for hospital        |
| PUT    | `/hospitals/{id}/load`                | Set movement status              |

### Shifts

| Method | Path              | Description                              |
|--------|-------------------|------------------------------------------|
| POST   | `/shifts`         | Start shift (driver only)                |
| GET    | `/shifts`         | List shifts                              |
| GET    | `/shifts/active`  | Get current active shift                 |
| GET    | `/shifts/{id}`    | Get shift by ID                          |
| PUT    | `/shifts/{id}`    | End shift                                |

### Routes

| Method | Path                       | Description                      |
|--------|----------------------------|----------------------------------|
| POST   | `/routes`                  | Create route + suggestions       |
| GET    | `/routes/{id}`             | Route detail                     |
| PUT    | `/routes/{id}`             | Update route timestamps          |
| GET    | `/routes/{id}/suggestions` | Ranked hospital suggestions      |

### Ambulances & Telemetry

| Method | Path                             | Description                              |
|--------|----------------------------------|------------------------------------------|
| GET    | `/ambulances`                    | List ambulances                          |
| POST   | `/ambulances`                    | Create ambulance                         |
| PUT    | `/ambulances/{id}`               | Update ambulance                         |
| POST   | `/ambulances/{id}/telemetry`     | Record GPS telemetry (driver+shift only) |

## Smoke Tests

### 1. Template + build (CI-friendly)

```bash
cd infrastructure
sam validate --template template.yaml --region us-east-1
cd api && npm ci && npm test && cd ..
sam build --template template.yaml
```

### 2. Unit tests

```bash
cd infrastructure/api
npm test          # vitest run (43 tests)
npm run test:watch # vitest watch mode
```

Test coverage includes:
- Auth handler: health check, key validation (valid/used/invalid), registration (email match, max_users, main_contact linkage), profile lookup
- Shifts handler: driver-only creation, duplicate shift prevention, active shift query, ownership-based end-shift
- Admin handler: contract creation with auto-invite, invite generation (role guard, contract scope, max_users, duplicate check), telemetry gating (driver+shift only)
- Response helpers and schema check utility
