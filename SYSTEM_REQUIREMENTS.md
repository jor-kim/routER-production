# System Requirements

This document outlines all software, hardware, and service requirements needed to deploy and run the routER EMS routing application.

## Overview

routER is a cloud-native application comprising:
- **Frontend**: Web app (React + TypeScript + Vite) and mobile app (React Native + Expo)
- **Backend**: AWS serverless infrastructure (SAM + Lambda + RDS + Cognito)
- **Database**: PostgreSQL with PostGIS extension
- **Deployment**: AWS Amplify (web), Expo EAS (mobile), AWS SAM (backend)

## Software Prerequisites

### Local Development Machine

#### Operating System
- **Windows 10/11** (with PowerShell 5.1 or higher)
- **macOS 12+** (Intel or Apple Silicon)
- **Linux** (Ubuntu 20.04+, Debian 11+)

#### Programming Languages & Runtime
- **Node.js**: 22.x LTS or higher
  - Download: https://nodejs.org/
  - Verify: `node --version` and `npm --version`

- **Python**: 3.8+ (optional, for AWS CLI)
  - Verify: `python --version` or `python3 --version`

#### AWS Tools

1. **AWS CLI v2**
   - Download: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html
   - Verify: `aws --version` (should show v2.x.x)
   - Configure: `aws configure` with your AWS credentials

2. **AWS SAM CLI** (≥ 1.100)
   - Install: `pip install aws-sam-cli` or via https://aws.amazon.com/serverless/sam/
   - Verify: `sam --version` (should show 1.100 or higher)

3. **AWS SSM Session Plugin** (for database access via bastion)
   - Install: https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html
   - Verify: `session-manager-plugin --version`

#### Database Tools

- **PostgreSQL Client Tools** (psql, pg_dump)
  - **Windows**: `winget install PostgreSQL.PostgreSQL` or download from https://www.postgresql.org/download/
  - **macOS**: `brew install postgresql@15`
  - **Linux**: `sudo apt-get install postgresql-client`
  - Verify: `psql --version`

#### Version Control

- **Git**: 2.30+
  - Download: https://git-scm.com/
  - Verify: `git --version`

#### Code Editor / IDE

- **Visual Studio Code** (recommended)
  - Download: https://code.visualstudio.com/
  - Extensions:
    - AWS Toolkit for Visual Studio Code
    - TypeScript Vue Plugin
    - ESLint
    - Prettier

#### Mobile Development (iOS/Android builds)

1. **Expo CLI** (installed via npm)
   ```bash
   npm install -g eas-cli
   ```
   - Verify: `eas --version`

2. **For local iOS builds (macOS only)**
   - Xcode 14+ from App Store
   - CocoaPods: `sudo gem install cocoapods`

3. **For local Android builds**
   - Android SDK (API 30+)
   - Android Build Tools

4. **Expo Account**
   - Create free account at https://expo.dev
   - Login: `eas login`

## AWS Account & Services

### Required AWS Services

1. **API Gateway** – REST API endpoints
2. **Lambda** – Serverless functions for backends
3. **RDS PostgreSQL** – Database with PostGIS extension
4. **Cognito** – User authentication and authorization
5. **Secrets Manager** – Database credentials storage
6. **CloudFormation** – Infrastructure as code via SAM
7. **S3** – Lambda code artifacts, CloudFront CDN
8. **CloudWatch** – Logs and monitoring
9. **EC2** – Bastion host for database access (optional)
10. **Amplify** – Web app hosting and CI/CD (optional)
11. **Location Service** – Route calculations (for routing optimization)
12. **WAF** – Web Application Firewall for API security

### AWS Account Setup

1. **Create AWS Account**: https://aws.amazon.com/
2. **Setup IAM User**:
   - With `AdministratorAccess` policy (for initial setup)
   - Or specific policies: AmazonAPIGatewayAdministrator, AWSCloudFormationFullAccess, AWSLambda_FullAccess, AmazonRDSFullAccess, AmazonCognitoPowerUser
3. **Create Access Keys**:
   - AWS Console → IAM → Users → Security Credentials
   - Save Access Key ID and Secret Access Key securely
4. **Configure AWS CLI**:
   ```bash
   aws configure
   # Enter: AWS Access Key ID, Secret Access Key, default region (e.g., us-east-1)
   ```

### AWS Region

- **Recommended**: `us-east-1` (N. Virginia) — best service availability
- **Alternative**: `us-west-2`, `eu-west-1`
- All resources should be in the same region

### AWS Costs (Estimated)

For a small deployment (< 1000 daily active users):
- **RDS PostgreSQL**: ~$30-50/month (db.t4g.micro)
- **Lambda**: ~$10-20/month (with free tier)
- **API Gateway**: ~$5-10/month (1M requests/month free tier)
- **Cognito**: ~$5-10/month (50K MAU free)
- **Total**: ~$50-100/month

Free tier includes 1 year of 750 hours RDS + Lambda free tier.

## Network Requirements

### Internet Access
- Stable internet connection required
- Outbound HTTPS (port 443) to AWS services

### Firewall Rules

If behind corporate firewall, allow:
- `*.amazonaws.com` (all AWS services)
- `npm.js.org` (npm package registry)
- `github.com` (for git operations)
- `expo.dev` (Expo services)

## Hardware Requirements

### Minimum (Local Development)

- **CPU**: 2 GHz dual-core processor
- **RAM**: 4 GB
- **Disk**: 10 GB free space
- **Network**: Broadband internet

### Recommended (Development + Testing)

- **CPU**: Intel i5/AMD Ryzen 5 or better
- **RAM**: 8-16 GB
- **Disk**: 50 GB SSD
- **Network**: Fiber/broadband

### For Production Deployment

AWS services are managed; your infrastructure scales automatically.

## Browser Support

### Web App

- **Chrome**: 90+
- **Firefox**: 88+
- **Safari**: 14+
- **Edge**: 90+
- Mobile browsers (iOS Safari 14+, Chrome Android 90+)

### Mobile App

- **iOS**: 13.0+ (via Expo Go or standalone build)
- **Android**: 9.0+ (via Expo Go or standalone APK/AAB)

## Dependency Stack

### Backend (AWS Lambda)

**Node.js 22.x Runtime**
- `pg` – PostgreSQL client
- `esbuild` – TypeScript compilation
- `@aws-sdk/*` – AWS service clients
- See `AWS_Infrastructure/infrastructure/api/package.json` for full list

### Web App

**Node.js 22.x**
- `react` 18.x
- `vite` 5.x
- `typescript` 5.6.x
- `tailwindcss` 3.x
- `react-router-dom` 6.x
- `leaflet` 1.9.x (maps)
- `recharts` 3.x (charting)
- See `Web_React_App/package.json` for full list

### Mobile App

**Node.js 22.x**
- `expo` 54.x
- `react-native` (via Expo)
- `@react-navigation` (routing)
- `aws-amplify` (auth + API)
- See `Mobile_React_App/package.json` for full list

### Database

**PostgreSQL 13+**
- PostGIS extension (geographic data)
- UUID support (built-in)

## Network & Connectivity

### For Web App

- **CDN**: Served via AWS CloudFront (global edge locations)
- **Latency**: Typically < 100ms from user to web app
- **API Calls**: Direct to API Gateway endpoint

### For Mobile App

- **Push Notifications**: AWS SNS (optional)
- **Location Services**: AWS Location Service for routing
- **Geofencing**: Native OS APIs (iOS, Android)

## Security Requirements

### SSL/TLS Certificates

- **Automatic** via AWS Certificate Manager
- All APIs require HTTPS
- TLS 1.2+ enforced

### Encryption

- **RDS**: Encrypted at rest (AES-256)
- **Cognito**: OAuth 2.0 / OpenID Connect
- **Database**: SSL-required connections

### Compliance

- **HIPAA-eligible** AWS services (if using HIPAA-covered entities)
- **Data Residency**: All data stays in chosen AWS region

## Testing & QA

### Unit Testing

- `vitest` (Lambda functions)
- `jest` (React components)

### Integration Testing

- AWS SAM local invoke
- Smoke tests (automated API testing)

### Load Testing

- AWS Lambda auto-scaling
- RDS can handle typical hospital operations

## Documentation

All required documentation is included in this monorepo:

| Document | Purpose |
|----------|---------|
| [README.md](README.md) | Project overview |
| [GETTING_STARTED.md](GETTING_STARTED.md) | Quick start guide |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Local development setup |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Production deployment |
| [SYSTEM_REQUIREMENTS.md](SYSTEM_REQUIREMENTS.md) | This document |
| [AWS_Infrastructure/README.md](AWS_Infrastructure/README.md) | Infrastructure details |
| [AWS_Infrastructure/infrastructure/ARCHITECTURE.md](AWS_Infrastructure/infrastructure/ARCHITECTURE.md) | System architecture |
| [AWS_Infrastructure/infrastructure/INTEGRATION.md](AWS_Infrastructure/infrastructure/INTEGRATION.md) | API integration |
| [Web_React_App/README.md](Web_React_App/README.md) | Web app documentation |
| [Mobile_React_App/README.md](Mobile_React_App/README.md) | Mobile app documentation |

## Troubleshooting

### AWS CLI Issues

```bash
# Verify credentials
aws sts get-caller-identity

# Check region
aws configure list

# Enable debug logging
aws --debug <command>
```

### Node/npm Issues

```bash
# Clear npm cache
npm cache clean --force

# Reinstall dependencies
rm -rf node_modules package-lock.json
npm install
```

### AWS SAM Issues

```bash
# Update SAM CLI
pip install --upgrade aws-sam-cli

# Validate template
sam validate --template template.yaml
```

### PostgreSQL Connection Issues

```bash
# Test connection
psql "postgresql://user:password@localhost:5432/routerDB"

# Enable verbose logging
psql -d routerDB -U postgres -v ON_ERROR_STOP=1 -f script.sql
```

## Support & Resources

- **AWS Documentation**: https://docs.aws.amazon.com/
- **Expo Documentation**: https://docs.expo.dev/
- **React Documentation**: https://react.dev/
- **PostgreSQL Documentation**: https://www.postgresql.org/docs/
- **GitHub Issues**: Report bugs and feature requests in this repository
