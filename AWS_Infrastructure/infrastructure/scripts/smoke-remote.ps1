# Remote smoke tests against a deployed API Gateway stage.
# Usage:
#   $env:API_BASE_URL = "https://xxxx.execute-api.us-east-1.amazonaws.com/dev"
#   .\infrastructure\scripts\smoke-remote.ps1
# Optional: $env:ID_TOKEN for authenticated checks

param(
  [string]$ApiBaseUrl = $env:API_BASE_URL
)

if (-not $ApiBaseUrl) {
  Write-Error "Set API_BASE_URL to your stack ApiEndpoint (include stage path, e.g. .../dev)"
  exit 1
}

$ApiBaseUrl = $ApiBaseUrl.TrimEnd('/')

function Test-Get([string]$Path, [int]$Expected = 200, [hashtable]$Headers = @{}) {
  $uri = "$ApiBaseUrl$Path"
  try {
    $r = Invoke-WebRequest -Uri $uri -Method GET -Headers $Headers -UseBasicParsing
    $code = $r.StatusCode
  } catch {
    $code = [int]$_.Exception.Response.StatusCode.value__
  }
  if ($code -ne $Expected) {
    Write-Error "GET $Path expected $Expected got $code"
    exit 1
  }
  Write-Host "OK GET $Path -> $code"
}

Test-Get "/health" 200

if ($env:ID_TOKEN) {
  $h = @{ Authorization = $env:ID_TOKEN }
  Test-Get "/hospitals" 200 $h
  Test-Get "/users/me" 200 $h
} else {
  Write-Host "Skip authenticated checks (set ID_TOKEN from /auth/login idToken to test /hospitals, /users/me)"
}

Write-Host "Remote smoke tests passed."
