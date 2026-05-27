# Development Guide

This document provides instructions for setting up a local development environment for routER, including backend, web, and mobile app development.

## Prerequisites

Ensure all items from [SYSTEM_REQUIREMENTS.md](SYSTEM_REQUIREMENTS.md) are installed.

Quick check:
```bash
node --version        # Should be 22.x
npm --version         # Should be 8.x or higher
git --version         # Should be 2.30+
aws --version         # Should be 2.x.x
sam --version         # Should be 1.100+
psql --version        # Should be 13+
```

## Project Structure

```
routER-Production/
├── AWS_Infrastructure/        Backend (SAM + Lambda + RDS)
│   ├── infrastructure/        SAM template, Lambda handlers, schemas
│   ├── public-schema/         Database SQL files (init.sql, seed.sql)
│   └── scripts/               Smoke tests, deployment scripts
├── Web_React_App/             React web application
├── Mobile_React_App/          React Native Expo app
└── Documentation files        README.md, DEPLOYMENT.md, etc.
```

## 1. Backend Development (AWS Lambda + PostgreSQL)

### 1.1 Local Setup

```bash
cd AWS_Infrastructure/infrastructure/api

# Install dependencies
npm install

# Create .env for local testing (optional)
cp .env.example .env
```

### 1.2 Develop Lambda Functions

Lambda handlers are in `api/src/handlers/`:

| Handler | File | Purpose |
|---------|------|---------|
| AuthFunction | `auth.ts` | User registration, login, profiles |
| HospitalsFunction | `hospitals.ts` | Hospital CRUD, specialties, nearby search |
| RoutingFunction | `routing.ts` | Route creation, suggestions, tracking |
| ShiftsFunction | `shifts.ts` | Shift start/end, active check |
| AdminFunction | `admin.ts` | Contracts, invites, users, telemetry |
| CognitoTriggerFunction | `cognitoTrigger.ts` | Email triggers |

Shared utilities in `api/src/lib/`:

| Module | Purpose |
|--------|---------|
| `db.ts` | PostgreSQL connection pooling |
| `auth.ts` | Cognito claims extraction |
| `response.ts` | CORS + JSON response helpers |
| `types.ts` | Domain types |

### 1.3 Type Definitions

All types are shared with the mobile and web apps:

```bash
# View shared types
cat AWS_Infrastructure/infrastructure/api/src/types.ts
```

**Example**: User type constraints:
```typescript
type UserType = 'admin' | 'manager' | 'driver' | 'hospital'
```

Ensure mobile/web types match backend (`Mobile_React_App/src/types/` and `Web_React_App/src/types/`).

### 1.4 Testing Lambda Functions Locally

#### Option A: SAM Local Invoke

```bash
cd AWS_Infrastructure/infrastructure

# Build SAM template
sam build

# Invoke a function locally
sam local invoke AuthFunction -e events/auth-register.json

# Start local API
sam local start-api --port 3001
```

#### Option B: Unit Tests

```bash
cd AWS_Infrastructure/infrastructure/api

# Run tests
npm run test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage
```

Example test file: `api/src/__tests__/handlers.test.ts`

#### Option C: Integration Tests

```bash
cd AWS_Infrastructure/infrastructure

# Run smoke tests (requires deployed stack)
export API_BASE_URL="https://<ApiBaseUrl>"
./scripts/smoke-remote.sh
```

### 1.5 Database Development

#### Start Local PostgreSQL (Docker)

```bash
# Run PostgreSQL in Docker
docker run --name router-postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=routerDB \
  -p 5432:5432 \
  -d postgres:15-alpine

# Verify connection
psql "postgresql://postgres:postgres@localhost:5432/routerDB" -c "SELECT 1"
```

#### Apply Schema Locally

```bash
# Initialize schema
psql "postgresql://postgres:postgres@localhost:5432/routerDB" \
  -v ON_ERROR_STOP=1 \
  -f AWS_Infrastructure/public-schema/init.sql

# Seed demo data
psql "postgresql://postgres:postgres@localhost:5432/routerDB" \
  -v ON_ERROR_STOP=1 \
  -f AWS_Infrastructure/public-schema/seed.sql

# Verify
psql "postgresql://postgres:postgres@localhost:5432/routerDB" -c "\dt"
```

#### View Database

```bash
# Connect to local database
psql "postgresql://postgres:postgres@localhost:5432/routerDB"

# List all tables
\dt

# Query sample data
SELECT * FROM hospitals LIMIT 5;
SELECT * FROM users LIMIT 5;
SELECT * FROM routes LIMIT 5;

# Exit
\q
```

### 1.6 Environment Variables

Create `.env` in `AWS_Infrastructure/infrastructure/api/`:

```env
NODE_ENV=development
DB_HOST=localhost
DB_PORT=5432
DB_NAME=routerDB
DB_USER=postgres
DB_PASSWORD=postgres
COGNITO_USER_POOL_ID=us-east-1_XXXXX  # From deployed stack
COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxx   # From deployed stack
LOG_LEVEL=debug
ROUTE_CALCULATOR_NAME=router-route-calc
AWS_REGION=us-east-1
```

## 2. Web App Development

### 2.1 Local Setup

```bash
cd Web_React_App

# Install dependencies
npm install

# Create .env from backend stack outputs
cp .env.example .env.local
```

### 2.2 Configure Environment

Create `Web_React_App/.env.local`:

```env
VITE_API_URL=http://localhost:3001  # SAM local API endpoint
VITE_COGNITO_USER_POOL_ID=us-east-1_XXXXX
VITE_COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxx
VITE_COGNITO_REGION=us-east-1
```

### 2.3 Start Development Server

```bash
cd Web_React_App

# Run dev server
npm run dev

# Output: Local:   http://localhost:5173/
# Open browser to http://localhost:5173/
```

### 2.4 Development Workflow

#### Project Structure

```
Web_React_App/src/
├── components/        Reusable React components
├── pages/             Page components (routed)
├── lib/               Utilities (API client, auth, etc.)
├── context/           React Context (auth, theme)
├── config/            Configuration files
├── types/             TypeScript types
└── App.tsx           Main app component
```

#### Hot Module Replacement (HMR)

```bash
# Automatic on file save via Vite
# Edit a component → see changes in ~100ms
```

#### Code Quality

```bash
# ESLint check
npm run lint

# Format with Prettier
npm run format

# Build for production
npm run build

# Preview production build
npm run preview
```

### 2.5 Testing

```bash
# Run tests (Vitest)
npm run test

# Watch mode
npm run test:watch

# Coverage
npm run test:coverage
```

### 2.6 Component Development

Example: Creating a new component

```typescript
// src/components/MyComponent.tsx
import { useState } from 'react'

export function MyComponent() {
  const [count, setCount] = useState(0)
  
  return (
    <div className="p-4">
      <button 
        onClick={() => setCount(c => c + 1)}
        className="bg-blue-500 text-white px-4 py-2 rounded"
      >
        Count: {count}
      </button>
    </div>
  )
}
```

## 3. Mobile App Development

### 3.1 Local Setup

```bash
cd Mobile_React_App

# Install dependencies
npm install

# Create .env
cp .env.example .env
```

### 3.2 Configure Environment

Create `Mobile_React_App/.env`:

```env
EXPO_PUBLIC_API_URL=http://localhost:3001
EXPO_PUBLIC_COGNITO_USER_POOL_ID=us-east-1_XXXXX
EXPO_PUBLIC_COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxx
EXPO_PUBLIC_COGNITO_REGION=us-east-1
```

### 3.3 Start Expo Development Server

```bash
cd Mobile_React_App

# Start Expo server
npx expo start

# Output:
# ▄▄▄▄▄ Use Up/Down Arrows to switch between dev clients
# ▄▄▄▄▄ Press s to switch to Expo Go
# ▄▄▄▄▄ Press w to open web
# ▄▄▄▄▄ Press i for iOS simulator
# ▄▄▄▄▄ Press a for Android emulator
```

### 3.4 Test on Device/Emulator

#### iOS Simulator (macOS only)

```bash
# From Expo CLI:
# Press i

# Or manually:
xcrun simctl boot <device-id>
open -a Simulator
npx expo start --ios
```

#### Android Emulator

```bash
# Start emulator first:
$ANDROID_HOME/emulator/emulator -avd <avd-name>

# From Expo CLI:
# Press a
```

#### Physical Device

```bash
# Install Expo Go:
# iOS: App Store → search "Expo Go"
# Android: Google Play Store → search "Expo Go"

# In Expo CLI:
# Scan QR code with camera (iOS) or Expo Go app (Android)
```

### 3.5 Development Workflow

#### Project Structure

```
Mobile_React_App/src/
├── components/     React Native components
├── screens/        Screen components (routed)
├── lib/            Utilities (API, auth, geofencing, etc.)
├── context/        React Context (auth, theme)
├── types/          TypeScript types
├── hooks/          Custom React hooks
├── navigation/     React Navigation routing
└── tasks/          Background tasks (geofencing, notifications)
```

#### Key Files

- **Screens**: `src/screens/LoginScreen.tsx`, `RoutingScreen.tsx`, etc.
- **Navigation**: `src/navigation/RootNavigator.tsx`
- **Auth**: `src/context/AuthContext.tsx`
- **API**: `src/lib/apiClient.ts`

#### Testing on Real Device

```bash
# Build for physical iOS device
eas build -p ios --profile development

# Build for physical Android device
eas build -p android --profile development

# Download and install on device
```

## 4. Git Workflow

### 4.1 Branching

```bash
# Main branch (production-ready)
git checkout main

# Development branch
git checkout develop

# Feature branch
git checkout -b feature/my-feature
```

### 4.2 Commit Messages

Follow conventional commits:

```bash
git commit -m "feat: add hospital load balancing"
git commit -m "fix: correct geofence radius calculation"
git commit -m "docs: update deployment guide"
git commit -m "refactor: simplify auth context"
git commit -m "test: add route suggestion tests"
```

### 4.3 Pull Requests

```bash
# Push feature branch
git push origin feature/my-feature

# Create PR on GitHub
# → Await code review
# → Merge to develop/main
```

## 5. Common Development Tasks

### 5.1 Add New API Endpoint

1. **Define handler** in `AWS_Infrastructure/infrastructure/api/src/handlers/`
2. **Add route** in `AWS_Infrastructure/infrastructure/template.yaml`
3. **Update types** in shared `types.ts`
4. **Test locally** with SAM local invoke
5. **Update API documentation** in `INTEGRATION.md`

### 5.2 Add New Database Table

1. **Update schema** in `AWS_Infrastructure/public-schema/init.sql`
2. **Add seed data** in `AWS_Infrastructure/public-schema/seed.sql`
3. **Update handler** to query new table
4. **Run local migration**: `psql ... -f init.sql`
5. **Test queries**

### 5.3 Add New Web Page

1. **Create component** in `Web_React_App/src/pages/MyPage.tsx`
2. **Add route** in `Web_React_App/src/navigation/` routing file
3. **Add navigation** link in `AppHeader.tsx`
4. **Style with Tailwind** CSS classes
5. **Test in dev server** at `http://localhost:5173/my-page`

### 5.4 Add New Mobile Screen

1. **Create screen** in `Mobile_React_App/src/screens/MyScreen.tsx`
2. **Add route** in `Mobile_React_App/src/navigation/`
3. **Add navigation** button/tab
4. **Test in Expo** emulator or physical device
5. **Rebuild for EAS** if adding native modules

## 6. Debugging

### 6.1 Backend Debugging

```bash
# Enable debug logging in environment
DEBUG=* sam local start-api

# Check Lambda logs in CloudWatch
aws logs tail /aws/lambda/router-stack-dev-AuthFunction --follow

# Use SAM debugging with breakpoints (IDE integration)
```

### 6.2 Web App Debugging

```bash
# React DevTools browser extension
# Available: Chrome, Firefox

# VS Code debugger
# Add launch.json config for browser debugging

# Console logging
console.log('Value:', value)
console.table(arrayData)
console.error('Error:', error)
```

### 6.3 Mobile App Debugging

```bash
# React Native Debugger
npm install -g react-native-debugger
react-native-debugger

# Or use Expo CLI console
npx expo start --dev-client

# Console logs visible in Expo CLI output
```

## 7. Performance Optimization

### 7.1 Frontend

```bash
# Build bundle analysis
npm run build -- --analyze

# Lazy load routes
import { lazy, Suspense } from 'react'
const HeavyComponent = lazy(() => import('./HeavyComponent'))
```

### 7.2 Backend

```bash
# Connection pooling: see lib/db.ts
# Indexes on frequently queried columns
# Pagination for large result sets
```

### 7.3 Database

```bash
# Create indexes
CREATE INDEX idx_routes_driver_id ON routes(driver_id);

# Analyze query plans
EXPLAIN ANALYZE SELECT * FROM routes WHERE driver_id = $1;
```

## 8. Code Organization & Standards

### 8.1 TypeScript

- **Strict mode**: enabled in `tsconfig.json`
- **No `any`**: use proper types instead
- **Naming**: PascalCase for types/interfaces, camelCase for variables

### 8.2 React Best Practices

- Functional components only
- Hooks for state management
- Context for global state (auth, theme)
- Separate concerns: UI, logic, API

### 8.3 API Conventions

- RESTful endpoints
- Consistent error responses
- CORS headers included
- JWT authentication via `Authorization` header

## 9. Troubleshooting

### 9.1 Database Connection Errors

```bash
# Verify PostgreSQL running
psql "postgresql://postgres:postgres@localhost:5432/routerDB" -c "SELECT 1"

# Check Docker container (if using Docker)
docker ps | grep postgres

# View logs
docker logs router-postgres
```

### 9.2 npm Installation Issues

```bash
# Clear cache
npm cache clean --force

# Reinstall
rm -rf node_modules package-lock.json
npm install
```

### 9.3 Expo Connection Issues

```bash
# Restart Expo CLI
# Ctrl+C to stop, then run again
npx expo start

# Check network (WiFi usually best)
# Ensure device on same network as dev machine
```

## 10. Resources

- [AWS SAM Documentation](https://docs.aws.amazon.com/serverless-application-model/)
- [React Documentation](https://react.dev/)
- [React Native Docs](https://reactnative.dev/)
- [Expo Documentation](https://docs.expo.dev/)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [PostgreSQL Docs](https://www.postgresql.org/docs/)

## Next Steps

1. ✅ Backend setup complete
2. ✅ Web app running locally
3. ✅ Mobile app running in emulator
4. 🚀 Ready to develop!

For deployment to production, see [DEPLOYMENT.md](DEPLOYMENT.md).
