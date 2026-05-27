# Deployment Guide

This document provides step-by-step instructions for deploying routER to production on AWS, including backend infrastructure, database setup, and frontend deployment.

## Prerequisites

Before deploying, ensure you have:

1. ✅ All items from [SYSTEM_REQUIREMENTS.md](SYSTEM_REQUIREMENTS.md) installed and configured
2. ✅ AWS account with appropriate IAM permissions
3. ✅ AWS CLI configured: `aws configure` (and `aws sts get-caller-identity` to verify)
4. ✅ Repository cloned: `git clone <repo-url> && cd routER-Production`

## 1. Backend Deployment (AWS Infrastructure)

### 1.1 Build the Lambda Functions

```bash
cd AWS_Infrastructure/infrastructure
npm install
npm run build
cd ..
```

### 1.2 SAM Build

```bash
sam build --template template.yaml
```

Output: CloudFormation template processed and staged in `.aws-sam/build/`

### 1.3 Deploy to AWS (First Time)

For **development** environment:

```bash
export AWS_REGION="us-east-1"
export ENVIRONMENT="dev"
export DB_PASSWORD="ChooseAStrongPassword123!"  # Change this!

sam deploy \
  --template-file .aws-sam/build/template.yaml \
  --stack-name router-stack-${ENVIRONMENT} \
  --parameter-overrides \
    Environment=${ENVIRONMENT} \
    DBPassword=${DB_PASSWORD} \
  --capabilities CAPABILITY_NAMED_IAM \
  --region ${AWS_REGION}
```

For **production** environment:

```bash
export AWS_REGION="us-east-1"
export ENVIRONMENT="prod"
export DB_PASSWORD="ChooseAVeryStrongPassword123!@#"  # Change this!
export ALLOWED_CORS_ORIGIN="https://app.yourdomain.com"
export WEB_APP_URL="https://app.yourdomain.com"
export MOBILE_SCHEME="routerapp"

sam deploy \
  --template-file .aws-sam/build/template.yaml \
  --stack-name router-stack-${ENVIRONMENT} \
  --parameter-overrides \
    Environment=${ENVIRONMENT} \
    DBPassword=${DB_PASSWORD} \
    AllowedCorsOrigin=${ALLOWED_CORS_ORIGIN} \
    WebAppUrl=${WEB_APP_URL} \
    MobileScheme=${MOBILE_SCHEME} \
  --capabilities CAPABILITY_NAMED_IAM \
  --region ${AWS_REGION}
```

### 1.4 Capture Stack Outputs

After successful deployment, retrieve stack outputs:

```bash
aws cloudformation describe-stacks \
  --stack-name router-stack-dev \
  --query "Stacks[0].Outputs" \
  --output table \
  --region us-east-1
```

**Save these values** for frontend configuration:

| Output | Use Case |
|--------|----------|
| `ApiBaseUrl` | `VITE_API_URL` (web), `EXPO_PUBLIC_API_URL` (mobile) |
| `CognitoUserPoolId` | `VITE_COGNITO_USER_POOL_ID`, `EXPO_PUBLIC_COGNITO_USER_POOL_ID` |
| `CognitoClientId` | `VITE_COGNITO_CLIENT_ID`, `EXPO_PUBLIC_COGNITO_CLIENT_ID` |
| `BastionInstanceId` | For database access via SSM |
| `DBEndpoint` | Database hostname |
| `DBSecretArn` | Retrieve DB password from Secrets Manager |

### 1.5 Initialize Database Schema

#### Open SSM Port Forward Tunnel

In **Terminal 1**, start the port forwarding tunnel:

```bash
aws ssm start-session \
  --target <BastionInstanceId> \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters host=<DBEndpoint>,portNumber=5432,localPortNumber=5432 \
  --region us-east-1
```

Keep this terminal open.

#### Apply Database Schema

In **Terminal 2**, apply the initial schema:

```bash
# Get database password from Secrets Manager
export DB_PASSWORD=$(aws secretsmanager get-secret-value \
  --secret-id <DBSecretArn> \
  --query "SecretString" \
  --output text \
  --region us-east-1 | jq -r '.password')

# Apply schema
psql "host=127.0.0.1 port=5432 dbname=routerDB user=postgres sslmode=require" \
  -v ON_ERROR_STOP=1 \
  -f AWS_Infrastructure/public-schema/init.sql

# Seed demo data
psql "host=127.0.0.1 port=5432 dbname=routerDB user=postgres sslmode=require" \
  -v ON_ERROR_STOP=1 \
  -f AWS_Infrastructure/public-schema/seed.sql
```

#### Verify Database

```bash
# Check schema was applied
curl https://<ApiBaseUrl>/health/database

# Expected response: {"schemaOk": true, "tables": [...]}
```

### 1.6 Create Initial Admin User

```bash
# Sign up as admin via API
curl -X POST https://<ApiBaseUrl>/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@yourdomain.com",
    "password": "AdminPassword123!",
    "name": "Admin User",
    "signupKey": "ADMIN-INIT-KEY"
  }'
```

Then create a contract and generate invite keys for managers/drivers.

## 2. Web App Deployment (AWS Amplify)

### 2.1 Create AWS Amplify App

```bash
cd Web_React_App

# Connect repository to Amplify
# Option A: Via AWS Console
# 1. Go to AWS Amplify console
# 2. Create new app → Connect repository → GitHub/CodeCommit
# 3. Select branch (main)
# 4. Configure build settings
# 5. Deploy

# Option B: Via Amplify CLI
npm install -g @aws-amplify/cli
amplify init
amplify publish
```

### 2.2 Configure Environment Variables

Create `.env.production` in `Web_React_App/`:

```env
VITE_API_URL=https://<ApiBaseUrl>
VITE_COGNITO_USER_POOL_ID=<CognitoUserPoolId>
VITE_COGNITO_CLIENT_ID=<CognitoClientId>
VITE_COGNITO_REGION=us-east-1
```

Set these in Amplify console:
1. App settings → Environment variables
2. Add each variable for production builds

### 2.3 Configure Custom Domain (Optional)

```bash
# In Amplify console:
# 1. Domain management → Add domain
# 2. Point DNS to Amplify nameservers
# 3. Wait for HTTPS certificate provisioning (~15 min)
```

### 2.4 Deploy Web App

```bash
# Option A: Automatic via Git push
git push origin main

# Option B: Manual deploy
cd Web_React_App
npm run build
amplify push

# Option C: Amplify console drag-and-drop
# Upload dist/ folder to Amplify console
```

Verify deployment:
```bash
curl https://<amplify-domain>/health
# Should return: {"status":"ok"}
```

## 3. Mobile App Deployment

### 3.1 Configure Expo Environment

Create `.env` in `Mobile_React_App/`:

```env
EXPO_PUBLIC_API_URL=https://<ApiBaseUrl>
EXPO_PUBLIC_COGNITO_USER_POOL_ID=<CognitoUserPoolId>
EXPO_PUBLIC_COGNITO_CLIENT_ID=<CognitoClientId>
EXPO_PUBLIC_COGNITO_REGION=us-east-1
```

### 3.2 Build for iOS (Mac Only)

```bash
cd Mobile_React_App
npm install
eas login

# Build for iOS
eas build -p ios --profile production

# Submit to App Store
eas submit -p ios
```

### 3.3 Build for Android

```bash
cd Mobile_React_App

# Build AAB for Google Play
eas build --platform android --profile play-aab

# Or build APK for testing
eas build --platform android --profile play-apk

# Submit to Google Play
eas submit -p android
```

### 3.4 Publish to App Stores

**iOS App Store:**
1. Create Apple Developer account
2. Create app in App Store Connect
3. Configure signing certificates via Expo
4. `eas submit -p ios --profile production`

**Google Play Store:**
1. Create Google Play Developer account
2. Create app in Google Play Console
3. Configure signing keystore via Expo
4. `eas submit -p android`

## 4. Post-Deployment Validation

### 4.1 Health Checks

```bash
# Backend API
curl https://<ApiBaseUrl>/health
curl https://<ApiBaseUrl>/health/database

# Web app
curl -I https://<web-domain>

# Database connectivity
psql "postgresql://postgres:password@<DBEndpoint>:5432/routerDB" -c "SELECT 1"
```

### 4.2 Smoke Tests

```bash
# Run integration tests
cd AWS_Infrastructure
export API_BASE_URL="https://<ApiBaseUrl>"
./infrastructure/scripts/smoke-remote.sh
```

### 4.3 Create Demo Users

```bash
# Via admin panel or API calls
# Example: Create manager invite
curl -X POST https://<ApiBaseUrl>/contracts/generate-keys \
  -H "Authorization: <admin-token>" \
  -H "Content-Type: application/json" \
  -d '{"count": 5, "user_type": "manager"}'
```

## 5. Monitoring & Logging

### 5.1 CloudWatch Logs

```bash
# View Lambda logs
aws logs tail /aws/lambda/router-stack-dev-AuthFunction --follow

# View API Gateway logs
aws logs tail /aws/apigateway/router-stack-dev --follow
```

### 5.2 Set Up Alarms

```bash
# Create CloudWatch alarm for Lambda errors
aws cloudwatch put-metric-alarm \
  --alarm-name router-lambda-errors \
  --alarm-description "Alert on Lambda function errors" \
  --metric-name Errors \
  --namespace AWS/Lambda \
  --statistic Sum \
  --period 300 \
  --threshold 5 \
  --comparison-operator GreaterThanThreshold
```

### 5.3 Enable X-Ray Tracing

```bash
# In template.yaml, enable X-Ray tracing on Lambda
# View traces: AWS Console → X-Ray → Service map
```

## 6. Scaling Configuration

### 6.1 Lambda Concurrency

```bash
# Set reserved concurrency (production)
aws lambda put-function-concurrency \
  --function-name router-stack-prod-AuthFunction \
  --reserved-concurrent-executions 100
```

### 6.2 RDS Performance Insights

```bash
# Enable Performance Insights in RDS console
# Monitor: CPU, connections, active sessions
```

### 6.3 CloudFront CDN

```bash
# Configure CDN for static assets
# Set cache behavior for /api/* → origin (no cache)
# Set cache behavior for /static/* → origin (1 day TTL)
```

## 7. Backup & Disaster Recovery

### 7.1 Automated RDS Backups

```bash
# Configured in template.yaml
# Retention: 30 days (production)
# Multi-AZ: Yes (production)
```

### 7.2 Manual Database Export

```bash
# Export database to S3
aws rds start-export-task \
  --export-task-identifier router-backup-$(date +%s) \
  --source-arn <DBResourceId> \
  --s3-bucket-name <bucket> \
  --s3-prefix backups/
```

### 7.3 Infrastructure as Code Backup

```bash
# Backup stack template
aws cloudformation get-template \
  --stack-name router-stack-prod > stack-backup-$(date +%Y%m%d).json
```

## 8. Troubleshooting

### 8.1 Deployment Failures

```bash
# Check stack events
aws cloudformation describe-stack-events \
  --stack-name router-stack-dev \
  --query 'StackEvents[0:10]'

# Validate template
sam validate --template template.yaml

# Check SAM build errors
sam build --debug
```

### 8.2 Database Connection Errors

```bash
# Test connection
psql "postgresql://postgres@<DBEndpoint>:5432/routerDB" -c "SELECT 1"

# Check security group
aws ec2 describe-security-groups \
  --group-ids <DBSecurityGroupId>

# Check RDS status
aws rds describe-db-instances \
  --db-instance-identifier router-prod-db
```

### 8.3 API Failures

```bash
# Check Lambda logs
aws logs tail /aws/lambda/router-stack-prod-RoutingFunction --follow

# Test API endpoint
curl -v https://<ApiBaseUrl>/health

# Check API Gateway settings
aws apigateway get-rest-apis
```

## 9. Rollback Procedures

### 9.1 Rollback Stack

```bash
# Rollback to previous version
aws cloudformation update-stack \
  --stack-name router-stack-prod \
  --use-previous-template

# Rollback Amplify deployment
# Via Amplify console: Deployments → Select previous → Redeploy
```

### 9.2 Database Rollback

```bash
# Restore from automated backup
aws rds restore-db-instance-from-db-snapshot \
  --db-instance-identifier router-prod-restored \
  --db-snapshot-identifier <snapshot-id>
```

## 10. Cleanup (Test/Staging Only)

### 10.1 Delete Stack

```bash
# Delete all AWS resources
aws cloudformation delete-stack \
  --stack-name router-stack-dev

# Wait for deletion
aws cloudformation wait stack-delete-complete \
  --stack-name router-stack-dev
```

### 10.2 Delete RDS Snapshot (Optional)

```bash
aws rds delete-db-snapshot \
  --db-snapshot-identifier <snapshot-id>
```

## Next Steps

1. ✅ Backend deployed and database initialized
2. ✅ Web app deployed on Amplify
3. ✅ Mobile app built and submitted to app stores
4. ✅ Health checks passing
5. 🚀 Production ready!

For additional help, see:
- [AWS_Infrastructure/infrastructure/README.md](AWS_Infrastructure/infrastructure/README.md)
- [AWS_Infrastructure/infrastructure/INTEGRATION.md](AWS_Infrastructure/infrastructure/INTEGRATION.md)
- [DEVELOPMENT.md](DEVELOPMENT.md)
