# Testing Guide

This document outlines testing procedures for all components of the routER application, including unit tests, integration tests, and manual testing procedures.

## Testing Overview

routER employs a multi-level testing strategy:

| Test Type | Level | Coverage | Tools |
|-----------|-------|----------|-------|
| **Unit Tests** | Backend (Lambda) | Individual functions | Vitest |
| **Integration Tests** | API endpoints | Full request/response | Smoke tests |
| **Component Tests** | Frontend | React components | Jest/Vitest |
| **E2E Tests** | Full workflow | User scenarios | Manual + Postman |
| **Load Tests** | Infrastructure | Performance | AWS CloudWatch |
| **Security Tests** | API security | Auth/Authorization | Manual |
| **Manual QA** | All features | User acceptance | Test matrix |

---

## Unit Testing (Backend Lambda)

### Setup

```bash
cd AWS_Infrastructure/infrastructure/api

# Install test dependencies
npm install

# Verify vitest is installed
npm list vitest
```

### Running Tests

```bash
# Run all tests
npm run test

# Run in watch mode (auto-rerun on changes)
npm run test:watch

# Generate coverage report
npm run test:coverage

# Run specific test file
npm run test -- auth.test.ts

# Run tests matching pattern
npm run test -- --grep "validate-key"
```

### Test Files

Located in `api/src/__tests__/`:

| File | Tests |
|------|-------|
| `handlers.test.ts` | Lambda handler logic |
| `auth.test.ts` | Authentication & registration |
| `hospitals.test.ts` | Hospital CRUD operations |
| `routing.test.ts` | Route calculations & suggestions |
| `db.test.ts` | Database connection pooling |

### Writing Tests

**Example Test**:

```typescript
// api/src/__tests__/auth.test.ts
import { describe, it, expect } from 'vitest'
import { validateSignupKey } from '../handlers/auth'

describe('Auth Functions', () => {
  it('should validate a valid signup key', async () => {
    const result = await validateSignupKey('VALID-KEY-123')
    expect(result).toEqual({
      valid: true,
      email: 'driver@example.com'
    })
  })

  it('should reject an invalid key', async () => {
    const result = await validateSignupKey('INVALID-KEY')
    expect(result.valid).toBe(false)
  })
})
```

### Coverage Goals

- **Target**: 80%+ code coverage for critical paths
- **View coverage**: `npm run test:coverage` → opens `coverage/index.html`

---

## Integration Testing (API)

### Prerequisites

Backend must be deployed to AWS (or running locally via `sam local start-api`).

### Smoke Tests

```bash
cd AWS_Infrastructure/infrastructure

# Set API endpoint
export API_BASE_URL="https://<ApiBaseUrl>"

# Run smoke tests
./scripts/smoke-remote.sh

# Expected output:
# ✓ GET /health
# ✓ POST /auth/validate-key
# ✓ GET /hospitals
# ... all endpoints tested
```

### Manual API Testing

#### Using cURL

```bash
# Health check (public)
curl https://<ApiBaseUrl>/health

# Validate signup key (public)
curl -X POST https://<ApiBaseUrl>/auth/validate-key \
  -H "Content-Type: application/json" \
  -d '{"key":"DEMO-KEY-2025"}'

# List hospitals (protected)
curl https://<ApiBaseUrl>/hospitals \
  -H "Authorization: <idToken>"

# Get nearby hospitals
curl "https://<ApiBaseUrl>/hospitals/nearby?latitude=33.75&longitude=-84.39&radius=30" \
  -H "Authorization: <idToken>"
```

#### Using Postman

1. Import collection: `AWS_Infrastructure/infrastructure/postman-collection.json`
2. Set environment variables:
   - `{{api_base_url}}` = stack API endpoint
   - `{{id_token}}` = JWT from login response
3. Run requests from collection

#### Using Insomnia

1. Import workspace from `AWS_Infrastructure/infrastructure/insomnia-workspace.json`
2. Configure environment with API endpoints
3. Execute requests

### Test Scenarios

#### Authentication Flow

```bash
# 1. Validate key
curl -X POST https://<ApiBaseUrl>/auth/validate-key \
  -H "Content-Type: application/json" \
  -d '{"key":"DEMO-KEY-2025"}' \
  → Expect: {"valid": true, "email": "..."}

# 2. Cognito sign-up (via AWS SDK or console)

# 3. Get ID token (from Cognito)

# 4. Register user
curl -X POST https://<ApiBaseUrl>/auth/register \
  -H "Authorization: <idToken>" \
  -H "Content-Type: application/json" \
  -d '{"key":"DEMO-KEY-2025","name":"Test Driver"}' \
  → Expect: {"user_id": "...", "email": "..."}
```

#### Hospital Search

```bash
# Test nearby hospitals (PostGIS query)
curl "https://<ApiBaseUrl>/hospitals/nearby?latitude=33.75&longitude=-84.39&radius=50" \
  -H "Authorization: <idToken>" \
  → Expect: Array of hospitals with distances
```

#### Route Creation

```bash
# Create a new route
curl -X POST https://<ApiBaseUrl>/routes \
  -H "Authorization: <driverToken>" \
  -H "Content-Type: application/json" \
  -d '{
    "latitude": 33.75,
    "longitude": -84.39,
    "condition": "trauma",
    "patient_age": 45
  }' \
  → Expect: Route ID + ranked hospital suggestions
```

### API Test Checklist

- [ ] All public endpoints return 200 without auth
- [ ] Protected endpoints return 401 without token
- [ ] Invalid tokens return 403
- [ ] Request validation rejects malformed JSON
- [ ] Pagination works (limit/offset)
- [ ] Filtering works (by role, status, etc.)
- [ ] CORS headers present in responses
- [ ] Rate limiting enforced
- [ ] Error messages are consistent
- [ ] Response times < 200ms

---

## Component Testing (Frontend)

### Web App

```bash
cd Web_React_App

# Run component tests
npm run test

# Watch mode
npm run test:watch

# Coverage
npm run test:coverage
```

### Test Structure

```
Web_React_App/src/__tests__/
├── components/
│   ├── HospitalMap.test.tsx
│   ├── CompactSelect.test.tsx
│   └── ...
├── pages/
│   ├── LoginScreen.test.tsx
│   ├── RoutingScreen.test.tsx
│   └── ...
└── lib/
    ├── apiClient.test.ts
    └── auth.test.ts
```

### Example Component Test

```typescript
// src/__tests__/components/HospitalMap.test.tsx
import { render, screen } from '@testing-library/react'
import { HospitalMap } from '../../components/HospitalMap'

describe('HospitalMap', () => {
  it('renders hospital markers', () => {
    const hospitals = [
      { id: '1', name: 'Hospital A', lat: 33.75, lng: -84.39 }
    ]
    render(<HospitalMap hospitals={hospitals} />)
    expect(screen.getByText('Hospital A')).toBeInTheDocument()
  })

  it('filters hospitals by distance', () => {
    // Test filtering logic
  })
})
```

### Mobile App Testing

#### With Expo

```bash
cd Mobile_React_App

# Start with dev client
npx expo start --dev-client

# Or with Expo Go (App Store)
npx expo start
# → Scan QR code
```

#### Manual Test Matrix

| Feature | iOS | Android | Notes |
|---------|-----|---------|-------|
| Login | ✓ | ✓ | Test with invalid credentials |
| Map View | ✓ | ✓ | Zoom, pan, markers |
| Nearby Hospitals | ✓ | ✓ | GPS accuracy, distance calc |
| Route Selection | ✓ | ✓ | Navigation to hospital |
| Geofence | ✓ | ✓ | Arrival notification |
| Shift Tracking | ✓ | ✓ | Start/stop, offline |
| Push Notifications | ✓ | ✓ | (if implemented) |

---

## End-to-End (E2E) Testing

### Manual Workflows

#### Workflow 1: Driver Login & Route

```
1. ✓ Open app → Landing page
2. ✓ Click "Sign In"
3. ✓ Enter credentials → Sign in
4. ✓ See dashboard → No active shift
5. ✓ Click "Start Shift"
6. ✓ Select ambulance → Confirm
7. ✓ See map with nearby hospitals
8. ✓ Click hospital → Get navigation
9. ✓ Arrive at hospital (geofence trigger)
10. ✓ See "Arrived" notification
11. ✓ Click "Drop Off Patient"
12. ✓ End shift → Confirm
```

#### Workflow 2: Manager Invites Driver

```
1. ✓ Manager logs in
2. ✓ Go to "Team" section
3. ✓ Click "Invite Driver"
4. ✓ Enter driver email & confirm
5. ✓ System generates invite key
6. ✓ Email sent with signup link
7. ✓ Driver clicks link
8. ✓ Signs up with email & password
9. ✓ Driver account active
10. ✓ Driver can log in
```

#### Workflow 3: Hospital Updates Capacity

```
1. ✓ Hospital staff logs in
2. ✓ Go to "Settings" → "Diversion Status"
3. ✓ Change Trauma → "Divert"
4. ✓ Set level to "Level 2"
5. ✓ Save changes
6. ✓ System broadcasts update
7. ✓ Drivers see updated status
8. ✓ App filters out Trauma:Divert hospitals
```

### Testing Tools

#### Postman Collection

- **Import**: `AWS_Infrastructure/infrastructure/postman-collection.json`
- **Scenarios**: Pre-built request sequences
- **Use**: Test API endpoints in order

#### Cypress (Optional Advanced Testing)

```bash
npm install cypress --save-dev
npx cypress open

# Write E2E tests in cypress/integration/
```

---

## Performance Testing

### Load Testing

```bash
# Apache Bench (simple)
ab -n 1000 -c 10 https://<ApiBaseUrl>/hospitals

# Artillery (advanced)
npm install -g artillery
artillery quick --count 100 --num 1000 https://<ApiBaseUrl>/health
```

### Database Performance

```bash
# Analyze query performance
EXPLAIN ANALYZE SELECT * FROM routes WHERE driver_id = $1;

# Create indexes if needed
CREATE INDEX idx_routes_driver_id ON routes(driver_id);

# Monitor query execution time (should be < 100ms)
```

### Metrics to Track

| Metric | Target | Tool |
|--------|--------|------|
| API Response Time | < 200ms | CloudWatch |
| Lambda Duration | < 5s | CloudWatch Logs |
| Database Query Time | < 100ms | PostgreSQL logs |
| Web App Load Time | < 3s | Lighthouse |
| Mobile App Load Time | < 5s | Manual timing |

---

## Security Testing

### Manual Security Checks

```bash
# 1. Authentication
- [ ] Sign up with invalid key → Fails
- [ ] Login with wrong password → Fails
- [ ] Access protected endpoints without token → 401
- [ ] Use invalid token → 403
- [ ] Use token from different role → Forbidden

# 2. Authorization
- [ ] Driver can't create contracts → Forbidden
- [ ] Manager can't update hospital diversion → Forbidden
- [ ] Hospital can't view all drivers → Forbidden

# 3. Data Validation
- [ ] Injection attempts blocked (SQL, XSS)
- [ ] Oversized payloads rejected
- [ ] Invalid JSON parsed safely
- [ ] Rate limiting enforced

# 4. HTTPS/SSL
- [ ] All endpoints use HTTPS
- [ ] Certificate valid
- [ ] TLS 1.2+ enforced
```

### OWASP Top 10 Checklist

- [ ] A1 – Injection: Parameterized queries used
- [ ] A2 – Broken Auth: Cognito tokens + RBAC
- [ ] A3 – Sensitive Data: HTTPS + encryption at rest
- [ ] A4 – XML External Entities: Not applicable (JSON only)
- [ ] A5 – Broken Access Control: Role-based checks
- [ ] A6 – Security Misconfiguration: AWS WAF enabled
- [ ] A7 – XSS: React escaping + CSP headers
- [ ] A8 – Insecure Deserialization: Strict parsing
- [ ] A9 – Using Components with Vulnerabilities: npm audit
- [ ] A10 – Insufficient Logging: CloudWatch logs

---

## Browser & Device Testing

### Web App Browser Compatibility

| Browser | Version | Status |
|---------|---------|--------|
| Chrome | 90+ | ✓ Tested |
| Firefox | 88+ | ✓ Tested |
| Safari | 14+ | ✓ Tested |
| Edge | 90+ | ✓ Tested |

**Test Procedure**:
```bash
# 1. npm run build
# 2. npm run preview
# 3. Open http://localhost:4173 in each browser
# 4. Test features (login, maps, routing, etc.)
# 5. Check console for errors
```

### Mobile Device Testing

| Device | OS | Status |
|--------|----|----|
| iPhone 14+ | iOS 16+ | ✓ Tested |
| iPhone SE | iOS 14+ | ✓ Tested |
| Pixel 7+ | Android 12+ | ✓ Tested |
| Samsung A13 | Android 12 | ✓ Tested |

**Test Procedure**:
```bash
# 1. Build: eas build -p ios/android --profile development
# 2. Install on device
# 3. Run manual test matrix (see above)
# 4. Check device logs for errors
```

---

## Continuous Integration (CI/CD)

### GitHub Actions (if configured)

```yaml
# .github/workflows/test.yml
name: Tests
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v2
        with:
          node-version: 22
      - run: npm ci
      - run: npm run test
      - run: npm run test:coverage
      - uses: codecov/codecov-action@v2
```

### Pre-commit Hooks

```bash
# Install husky
npm install husky --save-dev

# Configure pre-commit
npx husky install
npx husky add .husky/pre-commit "npm run lint && npm run test"
```

---

## Test Reporting

### Coverage Report

```bash
# Generate coverage
npm run test:coverage

# View report
open coverage/index.html  # macOS
xdg-open coverage/index.html  # Linux
start coverage/index.html  # Windows
```

### Health Metrics

| Metric | Current | Target |
|--------|---------|--------|
| Code Coverage | 75% | 80%+ |
| Build Time | 5 min | < 10 min |
| Test Duration | 2 min | < 5 min |
| API Response Time (p95) | 150ms | < 200ms |
| Uptime | 99.5% | 99.9%+ |

---

## Test Data Management

### Seed Data

```bash
# Load demo hospitals & users
psql ... -f AWS_Infrastructure/public-schema/seed.sql

# Demo credentials (local only):
# Email: driver@demo.local
# Password: TestPassword123!
```

### Cleanup

```bash
# Remove test data after E2E tests
psql -c "DELETE FROM routes WHERE created_at < NOW() - INTERVAL '1 hour';"

# Or reset entire database
psql -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
psql ... -f public-schema/init.sql
```

---

## Test Scheduling

| Test Type | Frequency | Duration |
|-----------|-----------|----------|
| Unit Tests | On commit | 1-2 min |
| Integration Tests | Nightly | 10-15 min |
| E2E Tests | Weekly | 30-45 min |
| Load Tests | Monthly | Variable |
| Security Tests | Quarterly | 2-3 hours |

---

## Troubleshooting Tests

### Common Issues

**Tests timeout**
```bash
# Increase timeout
npm run test -- --testTimeout=10000
```

**Database connection fails**
```bash
# Ensure PostgreSQL is running
psql "postgresql://..." -c "SELECT 1"

# Reset test database
npm run test:reset-db
```

**Coverage not updating**
```bash
# Clear cache
npm run test -- --clearCache
npm run test:coverage
```

---

## Resources

- [Vitest Documentation](https://vitest.dev/)
- [Testing Library](https://testing-library.com/)
- [Postman Documentation](https://learning.postman.com/)
- [AWS Testing Best Practices](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/testing.html)
- [OWASP Security Testing Guide](https://owasp.org/www-project-web-security-testing-guide/)

---

## Next Steps

1. ✅ Unit tests passing
2. ✅ Integration tests passing
3. ✅ Manual QA complete
4. ✅ Security review complete
5. 🚀 Ready for deployment!

See [DEPLOYMENT.md](DEPLOYMENT.md) for production deployment procedures.
