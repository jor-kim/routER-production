# Getting Started with routER

Welcome to **routER** — an EMS (Emergency Medical Services) routing and coordination application! This guide will help you get started quickly.

## What is routER?

routER is a comprehensive EMS routing platform that helps ambulance services and hospitals coordinate patient transfers efficiently. It provides:

- **Real-time routing** – Optimal hospital recommendations based on distance, specialties, and capacity
- **Hospital coordination** – Diversion status, capacity management, and wait time tracking
- **Driver coordination** – Shift management, GPS tracking, and route optimization
- **System administration** – User management, contract management, and analytics

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     User Interfaces                              │
├──────────────────────────────────┬──────────────────────────────┤
│   Web App (React + Tailwind)     │  Mobile App (React Native)   │
│   AWS Amplify hosted             │  Expo iOS/Android app        │
└──────────────────┬───────────────┴────────────────┬─────────────┘
                   │                                │
                   ▼                                ▼
         ┌─────────────────────────────────────────────────────┐
         │        AWS API Gateway + Cognito (Auth)            │
         │          ↓↓↓ All requests secured ↓↓↓              │
         └─────────────────────────────────────────────────────┘
                   │
    ┌──────────────┼──────────────────────────┬───────────┐
    ▼              ▼                          ▼           ▼
┌────────┐   ┌────────┐    ┌────────┐   ┌──────────┐ ┌──────────┐
│ Auth   │   │Hospitals│   │Routing │   │ Shifts   │ │ Admin    │
│Lambda  │   │Lambda  │    │Lambda  │   │ Lambda   │ │ Lambda   │
└────┬───┘   └────┬───┘    └────┬───┘   └────┬─────┘ └────┬─────┘
     │            │              │            │            │
     └────────────┴──────────────┴────────────┴────────────┘
                   │
        ┌──────────▼──────────────┐
        │  PostgreSQL + PostGIS   │
        │  (RDS encrypted)        │
        └─────────────────────────┘
```

## Quick Start (5 minutes)

### Prerequisites

Before you begin, ensure you have:
- Node.js 22.x ([download](https://nodejs.org/))
- Git ([download](https://git-scm.com/))
- AWS Account ([create](https://aws.amazon.com/)) — for backend deployment

### 1. Clone Repository

```bash
git clone https://github.com/your-org/router-production.git
cd routER-Production
```

### 2. Install Dependencies

```bash
# Backend
cd AWS_Infrastructure/infrastructure/api
npm install
cd ../../../

# Web App
cd Web_React_App
npm install
cd ../

# Mobile App (optional)
cd Mobile_React_App
npm install
cd ../
```

### 3. Run Backend Locally

```bash
cd AWS_Infrastructure/infrastructure

# Build & start local API server
sam build
sam local start-api --port 3001

# In a new terminal, you should see:
# Mounting AuthFunction at http://127.0.0.1:3001/auth [POST]
# Mounting HospitalsFunction at http://127.0.0.1:3001/hospitals [GET, POST, PUT]
# etc.
```

### 4. Run Web App

```bash
cd Web_React_App

# Create environment file
cat > .env.local << 'EOF'
VITE_API_URL=http://localhost:3001
VITE_COGNITO_USER_POOL_ID=local-dev
VITE_COGNITO_CLIENT_ID=local-dev
VITE_COGNITO_REGION=us-east-1
EOF

# Start dev server
npm run dev

# Open browser: http://localhost:5173/
```

### 5. Run Mobile App (Optional)

```bash
cd Mobile_React_App

# Create environment file
cat > .env << 'EOF'
EXPO_PUBLIC_API_URL=http://localhost:3001
EXPO_PUBLIC_COGNITO_USER_POOL_ID=local-dev
EXPO_PUBLIC_COGNITO_CLIENT_ID=local-dev
EXPO_PUBLIC_COGNITO_REGION=us-east-1
EOF

# Start Expo
npx expo start

# Press: a (Android), i (iOS), w (web)
```

**That's it!** You now have a local development environment running.

## Next Steps

### For Development

Follow the [DEVELOPMENT.md](DEVELOPMENT.md) guide for:
- Detailed local setup
- Backend Lambda development
- Frontend component development
- Database schema modifications
- Testing & debugging

### For Deployment

Follow the [DEPLOYMENT.md](DEPLOYMENT.md) guide for:
- AWS infrastructure deployment
- Database initialization on RDS
- Web app deployment to AWS Amplify
- Mobile app distribution to App Stores

### For Infrastructure Details

See [AWS_Infrastructure/README.md](AWS_Infrastructure/README.md) for:
- AWS SAM template overview
- Lambda function architecture
- Database schema
- Security configuration

## Documentation Index

| Document | Purpose |
|----------|---------|
| [README.md](README.md) | Project overview & architecture |
| [SYSTEM_REQUIREMENTS.md](SYSTEM_REQUIREMENTS.md) | Software & hardware requirements |
| [GETTING_STARTED.md](GETTING_STARTED.md) | **← You are here** |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Local development setup |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Production deployment |
| [AWS_Infrastructure/README.md](AWS_Infrastructure/README.md) | Backend infrastructure |
| [AWS_Infrastructure/infrastructure/ARCHITECTURE.md](AWS_Infrastructure/infrastructure/ARCHITECTURE.md) | System architecture details |
| [AWS_Infrastructure/infrastructure/INTEGRATION.md](AWS_Infrastructure/infrastructure/INTEGRATION.md) | API endpoint reference |
| [Web_React_App/README.md](Web_React_App/README.md) | Web application docs |
| [Mobile_React_App/README.md](Mobile_React_App/README.md) | Mobile application docs |

## Project Structure

```
routER-Production/
├── README.md                          ← Start here!
├── GETTING_STARTED.md                 ← You are here
├── DEVELOPMENT.md                     ← Local development
├── DEPLOYMENT.md                      ← Production deployment
├── SYSTEM_REQUIREMENTS.md             ← Requirements checklist
│
├── AWS_Infrastructure/                ← Backend (AWS SAM)
│   ├── infrastructure/
│   │   ├── template.yaml              CloudFormation/SAM template
│   │   ├── api/                       Lambda functions (TypeScript)
│   │   ├── ARCHITECTURE.md            System design
│   │   ├── INTEGRATION.md             API reference
│   │   └── README.md                  Infrastructure guide
│   ├── public-schema/                 Database SQL
│   │   ├── init.sql                   Schema creation
│   │   └── seed.sql                   Demo data
│   └── scripts/                       Deployment scripts
│
├── Web_React_App/                     ← Web Application
│   ├── src/
│   │   ├── pages/                     Page components
│   │   ├── components/                Reusable components
│   │   ├── lib/                       Utilities (API client, auth)
│   │   └── context/                   Global state (auth, theme)
│   ├── package.json                   Dependencies
│   ├── vite.config.ts                 Build config
│   └── README.md                      Web app guide
│
└── Mobile_React_App/                  ← Mobile Application
    ├── src/
    │   ├── screens/                   Screen components
    │   ├── components/                Reusable components
    │   ├── lib/                       Utilities
    │   ├── navigation/                React Navigation
    │   └── tasks/                     Background tasks (geofencing)
    ├── package.json                   Dependencies
    ├── app.json                       Expo config
    └── README.md                      Mobile app guide
```

## Key Features

### For EMS Drivers

- ✅ Start/stop shifts with GPS tracking
- ✅ View nearby hospitals with wait times
- ✅ Real-time routing to selected hospital
- ✅ Hospital contact information and specialties
- ✅ Offline fallback for critical data

### For Hospital Administrators

- ✅ Manage diversion status per specialty
- ✅ Track incoming ambulances (load balance)
- ✅ Set ER wall times and capacity
- ✅ Manage hospital information

### For EMS Managers

- ✅ Manage driver accounts and contracts
- ✅ View real-time driver locations and shift status
- ✅ Generate invite keys for drivers
- ✅ Track performance metrics

### For System Administrators

- ✅ Create contracts and organizations
- ✅ Manage all users and roles
- ✅ Generate API keys and manage permissions
- ✅ View system health and logs

## Technology Stack

### Frontend

- **Web**: React 18, TypeScript, Vite, Tailwind CSS, React Router
- **Mobile**: React Native (via Expo 54), TypeScript, React Navigation

### Backend

- **Runtime**: AWS Lambda (Node.js 22.x)
- **API**: API Gateway + REST endpoints
- **Auth**: AWS Cognito (JWT tokens)
- **Database**: PostgreSQL 13+ with PostGIS
- **Infrastructure**: AWS SAM (Serverless Application Model)

### AWS Services

- API Gateway, Lambda, RDS, Cognito, CloudFront, S3, Amplify, CloudWatch, Secrets Manager

## Common Commands

```bash
# Backend
sam build                    # Build SAM template
sam local start-api         # Start local API server
sam deploy --guided         # Deploy to AWS

# Web App
npm run dev                 # Start dev server
npm run build               # Production build
npm run lint                # Check code quality

# Mobile App
npx expo start              # Start Expo dev server
eas build -p ios            # Build for iOS
eas build -p android        # Build for Android
eas submit                  # Submit to app stores

# Database (local Docker PostgreSQL)
docker run -d --name router-postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=routerDB \
  -p 5432:5432 \
  postgres:15-alpine

# Database access
psql "postgresql://postgres:postgres@localhost:5432/routerDB"
```

## User Roles & Permissions

| Role | Can | Example |
|------|-----|---------|
| **Admin** | Create contracts, manage all users, system config | routER team lead |
| **Manager** | Invite drivers, view metrics, manage contract | EMS dispatch manager |
| **Driver** | Create shifts, view routes, track location | Ambulance driver |
| **Hospital** | Set diversion status, manage capacity | Hospital ED coordinator |

## Authentication Flow

```
1. User signs up with invite key
   ↓
2. Cognito creates account (secured)
   ↓
3. App requests JWT token (idToken)
   ↓
4. Token included in all API requests
   ↓
5. API validates token + role
   ↓
6. Access granted/denied
```

## Database Schema Highlights

Key tables:
- `users` – User accounts (admin, manager, driver, hospital)
- `contracts` – EMS contracts & organizations
- `hospitals` – Hospital info, location, wait times
- `hospital_specialties` – Diversion status per specialty
- `shifts` – Driver shift tracking
- `routes` – Patient routing & optimization
- `route_suggestions` – AI-ranked hospital recommendations

## API Endpoints

### Public (No Auth)
- `GET /health` – Health check
- `POST /auth/validate-key` – Validate signup key

### Protected (Auth Required)
- `GET /hospitals` – List all hospitals
- `GET /hospitals/nearby?lat=&lng=&radius=` – Nearby search
- `POST /routes` – Start route, get suggestions
- `GET /auth/me` – User profile
- ... and many more!

See [AWS_Infrastructure/infrastructure/INTEGRATION.md](AWS_Infrastructure/infrastructure/INTEGRATION.md) for complete API reference.

## Network Diagram

```
User Device (iOS/Android/Web)
       ↓
   Cognito Auth
       ↓
   API Gateway (HTTPS)
       ↓
AWS Lambda Functions
       ↓
PostgreSQL (PostGIS)
       ↓
AWS S3 + CloudFront CDN
```

## Performance

- **API Response Time**: < 200ms (average)
- **Mobile App**: ~20 MB download size
- **Web App**: ~500 KB initial bundle (with lazy loading)
- **Database**: PostGIS indexed queries for geo-proximity

## Security

- ✅ All traffic encrypted (HTTPS/TLS 1.2+)
- ✅ JWT token-based API auth
- ✅ AWS WAF on API Gateway
- ✅ Database encryption at rest
- ✅ Role-based access control (RBAC)
- ✅ Audit logs in CloudWatch

## Support & Troubleshooting

### Common Issues

**"Cannot find module"**
```bash
npm install              # Reinstall dependencies
npm cache clean --force  # Clear npm cache
```

**"AWS credentials not found"**
```bash
aws configure           # Setup AWS credentials
aws sts get-caller-identity  # Verify config
```

**"Database connection refused"**
```bash
psql ... -c "SELECT 1"  # Test connection
docker ps | grep postgres  # Check Docker container
```

**"Port already in use"**
```bash
# Find process using port
lsof -i :3001           # macOS/Linux
netstat -ano | findstr :3001  # Windows

# Kill process and retry
sam local start-api --port 3002  # Use different port
```

### Getting Help

1. Check the documentation files (see [Documentation Index](#documentation-index))
2. Search [GitHub Issues](https://github.com/your-org/router-production/issues)
3. Contact the development team
4. Check AWS documentation for service-specific issues

## Contribution Guidelines

1. Create a feature branch: `git checkout -b feature/my-feature`
2. Make changes and test locally
3. Commit with clear messages: `git commit -m "feat: describe change"`
4. Push to branch: `git push origin feature/my-feature`
5. Create Pull Request for review
6. After approval, merge to `develop`, then `main`

## License & Legal

- **Source Code**: [Your License]
- **Privacy**: See [Privacy Policy](Web_React_App/src/pages/Privacy.tsx)
- **Terms**: [Your Terms of Service]

## Roadmap

- ✅ Phase 1: Core routing & hospital coordination
- 🚧 Phase 2: AI-powered route optimization
- 📋 Phase 3: Mobile deep linking & offline mode
- 📋 Phase 4: Analytics dashboard & reporting
- 📋 Phase 5: Third-party integrations (CAD systems)

## Next Steps

Ready to dive in?

1. **👨‍💻 Start developing**: [DEVELOPMENT.md](DEVELOPMENT.md)
2. **🚀 Deploy to production**: [DEPLOYMENT.md](DEPLOYMENT.md)
3. **📖 Read the architecture**: [ARCHITECTURE.md](AWS_Infrastructure/infrastructure/ARCHITECTURE.md)
4. **🔌 Integrate with APIs**: [INTEGRATION.md](AWS_Infrastructure/infrastructure/INTEGRATION.md)

---

**Happy coding! 🚑** Questions? Check the [documentation index](#documentation-index) or reach out to the team.
