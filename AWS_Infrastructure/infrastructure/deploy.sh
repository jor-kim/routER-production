#!/bin/bash
set -e

ENVIRONMENT=${1:-dev}
AWS_REGION=${2:-us-east-1}

echo "========================================="
echo "Deploying RoutER SAM stack"
echo "  Environment: $ENVIRONMENT"
echo "  Region:      $AWS_REGION"
echo "========================================="

echo ""
echo "[1/4] Building Lambda functions..."
cd api
npm install
npm run build
cd ..

echo ""
echo "[2/4] Validating SAM template..."
sam validate --template template.yaml --region "$AWS_REGION"

echo ""
echo "[3/4] Building SAM application..."
sam build --template template.yaml

echo ""
echo "[4/4] Deploying SAM application..."
sam deploy \
  --stack-name "router-stack-$ENVIRONMENT" \
  --region "$AWS_REGION" \
  --parameter-overrides \
    "Environment=$ENVIRONMENT" \
    "DBUser=postgres" \
    "DBName=router_db" \
  --capabilities CAPABILITY_NAMED_IAM \
  --no-confirm-changeset \
  --no-fail-on-empty-changeset

echo ""
echo "========================================="
echo "Deployment complete!"
echo "  Stack:  router-stack-$ENVIRONMENT"
echo "  Region: $AWS_REGION"
echo ""
echo "Stack outputs:"
aws cloudformation describe-stacks \
  --stack-name "router-stack-$ENVIRONMENT" \
  --region "$AWS_REGION" \
  --query "Stacks[0].Outputs[*].{Key:OutputKey,Value:OutputValue}" \
  --output table
echo "========================================="
