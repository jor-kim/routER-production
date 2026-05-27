# routER – Architecture

## System overview

```
┌──────────────┐      JWT       ┌──────────────────┐
│  Expo / RN   │───────────────▸│  API Gateway     │
│  mobile app  │◂───────────────│  (REST, Cognito  │
└──────────────┘    JSON resp   │   authorizer)    │
                                └────────┬─────────┘
                                         │ Lambda proxy
                ┌────────────────────────┬┴───────────────────────┐
                ▼            ▼           ▼           ▼            ▼
          AuthFunction  HospitalsFunc  RoutingFunc  ShiftsFunc  AdminFunc
                │            │           │           │            │
                └────────────┴───────────┴───────────┴────────────┘
                                         │
                                  ┌──────┴──────┐
                                  │  RDS Postgres│
                                  │  (PostGIS)   │
                                  └─────────────┘

       Cognito CustomMessage Trigger
       ┌──────────────────────────────┐
       │ CognitoTriggerFunction       │
       │ Sends role-aware invite email│
       │ (driver→mobile, other→web)   │
       └──────────────────────────────┘
```

## Invite & registration lifecycle

```
Admin creates contract ──▶ manager invite key generated
                             │
                   Cognito CustomMessage trigger
                   sends email with prefilled link
                             │
              ┌──────────────┴──────────────┐
              ▼                             ▼
     Driver invite link            Manager/hospital invite link
     routerapp://signup?...        https://web/signup?...
              │                             │
              ▼                             ▼
       Mobile SignUp                  Web SignUp
       (key + email prefilled)       (key + email prefilled)
              │                             │
              └──────────┬──────────────────┘
                         ▼
              POST /auth/validate-key
              Cognito sign-up + sign-in
              POST /auth/register
              (enforces email match, single-use key,
               max_users, sets main_contact for 1st manager)
```

## Lambda → handler mapping

| Lambda (template.yaml) | Source file                     | Purpose                                        |
|------------------------|---------------------------------|------------------------------------------------|
| `AuthFunction`         | `api/src/handlers/auth.ts`      | Health check, key validation, user registration, profile |
| `HospitalsFunction`    | `api/src/handlers/hospitals.ts` | Hospital CRUD, specialties/diversion, nearby search, load balance |
| `RoutingFunction`      | `api/src/handlers/routing.ts`   | Route lifecycle, Haversine-ranked suggestions   |
| `ShiftsFunction`       | `api/src/handlers/shifts.ts`    | Shift start / end / active check (driver-only create) |
| `AdminFunction`        | `api/src/handlers/admin.ts`     | Contracts, invite generation, users, ambulances, telemetry (driver+shift gated) |
| `CognitoTriggerFunction` | `api/src/handlers/cognitoTrigger.ts` | Cognito CustomMessage trigger – role-aware invite emails |

Shared code lives in `api/src/lib/`:

| Module          | Purpose                              |
|-----------------|--------------------------------------|
| `lib/db.ts`     | pg `Pool` singleton (reused across warm Lambda invocations) |
| `lib/response.ts` | Standard JSON + CORS response builders |
| `lib/auth.ts`   | Extract Cognito identity from API GW claims, look up app user from DB |
| `lib/types.ts`  | Domain types / enums mirroring the DB and mobile app types |

## API routes

### Public (no auth)

| Method | Path                 | Lambda         | Notes                          |
|--------|----------------------|----------------|--------------------------------|
| GET    | `/health`            | AuthFunction   | Health check                   |
| GET    | `/health/database`   | AuthFunction   | Schema check                   |
| POST   | `/auth/validate-key` | AuthFunction   | Validate a generated signup key; returns bound email |

### Protected (Cognito JWT required)

| Method | Path                                  | Lambda            | Notes                                    |
|--------|---------------------------------------|-------------------|------------------------------------------|
| POST   | `/auth/register`                      | AuthFunction      | Create DB user after Cognito signup. Enforces email match, single-use key, max_users, sets main_contact for first manager. |
| GET    | `/auth/me`                            | AuthFunction      | Current user profile                     |
| GET    | `/hospitals`                          | HospitalsFunction | List all hospitals                       |
| GET    | `/hospitals/nearby?lat=&lng=&radius=` | HospitalsFunction | PostGIS proximity search (radius in km)  |
| GET    | `/hospitals/{id}`                     | HospitalsFunction | Single hospital                          |
| GET    | `/hospitals/{id}/specialties`         | HospitalsFunction | Specialties + diversion status           |
| PUT    | `/hospitals/{id}/specialties/{key}`   | HospitalsFunction | Update diversion / level                 |
| GET    | `/hospitals/{id}/load`                | HospitalsFunction | Current load balance entries             |
| PUT    | `/hospitals/{id}/load`                | HospitalsFunction | Upsert driver movement status            |
| POST   | `/routes`                             | RoutingFunction   | Start route + generate suggestions       |
| GET    | `/routes/{id}`                        | RoutingFunction   | Get route details                        |
| PUT    | `/routes/{id}`                        | RoutingFunction   | Update arrival, timestamps, nav history  |
| GET    | `/routes/{id}/suggestions`            | RoutingFunction   | Ranked hospital suggestions              |
| POST   | `/shifts`                             | ShiftsFunction    | Start shift (**driver only**, prevents duplicates) |
| GET    | `/shifts`                             | ShiftsFunction    | List caller's shifts (admin/manager: all with `?all=true`) |
| GET    | `/shifts/active`                      | ShiftsFunction    | Get caller's currently active shift      |
| GET    | `/shifts/{id}`                        | ShiftsFunction    | Get shift by ID (owner or privileged)    |
| PUT    | `/shifts/{id}`                        | ShiftsFunction    | End shift (owner, contract manager, or admin) |
| GET    | `/contracts`                          | AdminFunction     | List contracts (admin: all, manager: own)|
| POST   | `/contracts`                          | AdminFunction     | Create contract + auto-generate manager invite key (admin only) |
| GET    | `/contracts/{id}`                     | AdminFunction     | Get contract                             |
| PUT    | `/contracts/{id}`                     | AdminFunction     | Update contract (admin only)             |
| POST   | `/contracts/{id}/invite`              | AdminFunction     | Generate invite for manager or driver (admin/manager) |
| GET    | `/users`                              | AdminFunction     | List users (scoped by role)              |
| GET    | `/users/{id}`                         | AdminFunction     | Get user (manager scoped to own contract) |
| GET    | `/ambulances`                         | AdminFunction     | List ambulances (scoped by contract)     |
| POST   | `/ambulances`                         | AdminFunction     | Create ambulance                         |
| PUT    | `/ambulances/{id}`                    | AdminFunction     | Update ambulance status / location       |
| POST   | `/ambulances/{id}/telemetry`          | AdminFunction     | Record GPS point (**driver + active shift only**) |

## Role → route → data mapping

| User role  | Typical actions                                    | API routes used                                         | Data accessed                                      |
|------------|----------------------------------------------------|---------------------------------------------------------|----------------------------------------------------|
| **admin**  | Create contracts + initial manager invite, view all users | POST/GET/PUT `/contracts`, POST `/contracts/:id/invite`, GET `/users`, GET `/ambulances` | contracts, users, ambulances |
| **manager**| Invite drivers/managers to own contract, view own contract | GET `/contracts/{id}`, POST `/contracts/:id/invite`, GET `/users`, GET `/ambulances` | contracts (own), users (own contract), ambulances |
| **driver** | Start shift, route patients, update load, send telemetry | POST/GET `/shifts`, GET `/shifts/active`, POST/GET/PUT `/routes`, PUT `/hospitals/{id}/load`, POST `/ambulances/{id}/telemetry` | shifts, routes, route_suggestions, hospital_load_balance, ambulance_telemetry |
| **hospital** | Update diversion status, view load               | PUT `/hospitals/{id}/specialties/{key}`, GET `/hospitals/{id}/load` | hospital_specialties, hospital_load_balance       |

## Auth flow

1. **Admin** calls `POST /contracts` with `agencyName`, `mainContactEmail`, etc. → A contract is created with a manager invite key. The invite key is bound to the manager's email.
2. **Cognito CustomMessage trigger** sends the manager an email with a link to the web signup page, pre-filling the key and email.
3. **Manager** clicks the link, completes signup (Cognito + `POST /auth/register`). Registration validates the key, email match, and sets `main_contact_user_id` on the contract.
4. **Manager** invites drivers/managers via `POST /contracts/:id/invite` → each invite generates a key bound to the invitee's email. Driver invites link to the mobile app; manager invites link to the web app.
5. **Invitees** click their link, complete signup. `POST /auth/register` enforces email match, single-use key, and `max_users` limit.
6. **Drivers** start shifts via `POST /shifts` (only one active shift allowed). While on shift, the mobile app sends location pings via `POST /ambulances/:id/telemetry` (backend rejects telemetry from drivers without an active shift).

## Invite key schema

Keys are stored in the `contracts.generated_keys` JSONB column. Each entry:

```json
{
  "key": "ABC123DEFGHIJKLM",
  "user_type": "manager" | "driver",
  "email": "invitee@example.com",
  "is_used": false,
  "created_at": "2026-03-30T12:00:00Z"
}
```

## UUID-only identifiers

All primary keys use `UUID DEFAULT uuid_generate_v4()`, including `route_suggestions.suggestion_id` and `ambulance_telemetry.telemetry_id` (previously `BIGSERIAL`). This ensures globally unique, non-guessable IDs across all tables.

## Geo / nearby queries

Hospital proximity search uses **PostGIS `ST_DWithin`** with the GIST index on `hospitals.location`. This is efficient and accurate for Earth-surface distance.

Route suggestions rank hospitals by a simple **Haversine-based travel estimate** (distance / 60 km/h) plus ER wall time. No external mapping API is called – this keeps the Lambda in-VPC without needing a NAT Gateway.

**Future**: swap in Google Maps Distance Matrix API for real drive-time estimates (requires NAT Gateway or VPC endpoint for HTTPS egress).

## Design decisions

| Decision | Rationale |
|----------|-----------|
| 6 Lambdas (5 API + 1 Cognito trigger) | Clear bounded contexts; manageable for a junior dev; SAM Events block documents every route |
| Cognito CustomMessage trigger for invite emails | Role-aware links (driver→mobile deep link, manager→web URL) without requiring SES setup |
| Email-bound invite keys | Prevents key sharing; only the intended invitee can register with a given key |
| Driver-only shift creation | Business rule: only drivers operate ambulances |
| Active-shift telemetry gate | Prevents stale/unauthorized location data from non-active drivers |
| DB credentials injected at deploy time via `{{resolve:secretsmanager:...}}` | Avoids needing a VPC endpoint for Secrets Manager at runtime |
| Lambdas in VPC, no NAT Gateway | Only resource Lambdas need is RDS (in same VPC). No external HTTP calls in MVP |
| PostGIS instead of external geo API | Zero additional cost, works in-VPC, accurate for proximity ranking |
| `burn` added to `hospital_specialty_type` | Mobile app includes `burn` in its `SPECIALTIES` array |
| Cognito custom attributes NOT used for authorization | DB is the source of truth for user roles |

## Schema note

The `hospital_specialties.specialty_level` column is `TEXT` (not a typed enum) because each specialty has its own set of valid levels (e.g. `T-I`..`T-IV` for trauma vs `CSC`..`RTSC` for stroke). Validation is done in application code using the `VALID_SPECIALTY_LEVELS` map in `lib/types.ts`.

## Web admin panel – future backend wiring

The web app (`Web_React_App/`) includes an admin panel (`/admin`) with three tabs:

| Tab | Current behavior (mock) | Backend wiring needed |
|-----|------------------------|----------------------|
| **Add Users** | Generates invite keys stored in `localStorage` | Wire to `POST /contracts/{id}/invite` (for contract-scoped invites) or a new `POST /admin/invite` endpoint for hospital-only invites |
| **Contracts** | Creates mock contracts in `localStorage` | Wire to `POST /contracts` (admin-only, already defined in SAM). Contract creation auto-generates a manager invite key |
| **Database** | Renders mock rows from `mockDb.ts` mirroring `init.sql` schema | Requires new admin-only endpoints (e.g. `GET /admin/tables/{name}`) in `AdminFunction`, gated to `user_type = 'admin'`. Should expose a constrained allowlist of table names and apply pagination. Do **not** expose raw SQL or schema introspection |

RBAC enforcement for all admin endpoints should verify `user_type = 'admin'` from the DB user record (looked up via Cognito sub), consistent with the existing pattern in `lib/auth.ts`.
