@echo off
setlocal enabledelayedexpansion

echo =========================================
echo Deploying RoutER SAM stack
echo =========================================

echo.
echo [1/3] Validating SAM template...
call sam validate --template template.yaml --region us-east-1

echo.
echo [2/3] Building SAM application...
call sam build

echo.
echo [3/3] Deploying SAM application...
call sam deploy

echo.
echo =========================================
echo Deployment complete!
echo =========================================
