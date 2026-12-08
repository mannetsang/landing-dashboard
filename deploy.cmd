@echo off
rem ===================================================================
rem  Superhairpieces landing page dashboard - deploy to Cloud Run
rem  Double-click or run from a Command Prompt in this folder:
rem      deploy.cmd           (create secret if missing + deploy)
rem      deploy.cmd check     (show settings only, change nothing)
rem  Override any default first, e.g. in the same Command Prompt:
rem      set GA4_PROPERTY_ID=123456789
rem      deploy.cmd
rem  No PowerShell scripts and no service-account key files are used.
rem ===================================================================
setlocal EnableExtensions
cd /d "%~dp0"

set "SDK=%LOCALAPPDATA%\Google\Cloud SDK\google-cloud-sdk"
set "GCLOUD=%SDK%\bin\gcloud.cmd"
if not exist "%GCLOUD%" (
  echo [error] gcloud not found at "%GCLOUD%"
  echo Install the Google Cloud SDK or edit the GCLOUD line in this file.
  exit /b 1
)

if not defined PROJECT set "PROJECT=shp-outreach-desk"
if not defined REGION set "REGION=us-central1"
if not defined SERVICE set "SERVICE=landing-dashboard"
if not defined SA set "SA=landing-dashboard@shp-outreach-desk.iam.gserviceaccount.com"
if not defined SECRET set "SECRET=landing-dashboard-app-password"
if not defined GA4_PROPERTY_ID set "GA4_PROPERTY_ID=294602181"
if not defined MERCHANT_ID set "MERCHANT_ID=289630622"
if not defined GSC_SITE_URL set "GSC_SITE_URL=sc-domain:superhairpieces.com"
rem Password file lives OUTSIDE this folder so it is never uploaded.
if not defined PWFILE set "PWFILE=%USERPROFILE%\landing-dashboard-APP_PASSWORD.txt"

echo.
echo Project ........ %PROJECT%
echo Region ......... %REGION%
echo Service ........ %SERVICE%
echo Runs as ........ %SA%
echo Secret ......... %SECRET%  (env APP_PASSWORD)
echo GSC_SITE_URL ... %GSC_SITE_URL%
echo GA4_PROPERTY_ID  %GA4_PROPERTY_ID%
echo MERCHANT_ID .... %MERCHANT_ID%
echo Password file .. %PWFILE%
echo.
if /i "%~1"=="check" (
  echo Check only - nothing was changed.
  exit /b 0
)

rem ---------- 1. APP_PASSWORD secret ----------
call "%GCLOUD%" secrets describe "%SECRET%" --project "%PROJECT%" --format "value(name)" >nul 2>&1
if not errorlevel 1 goto secret_exists

echo Secret %SECRET% not found - creating it with a random password.
if exist "%PWFILE%" (
  echo Reusing the password already saved in "%PWFILE%".
  goto create_secret
)
set "PY=%SDK%\platform\bundledpython\python.exe"
if exist "%PY%" (
  "%PY%" -c "import secrets,os;open(os.environ['PWFILE'],'w').write(secrets.token_urlsafe(18))"
) else (
  powershell -NoProfile -NonInteractive -Command "$b=New-Object byte[] 18;[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b);[IO.File]::WriteAllText($env:PWFILE,([Convert]::ToBase64String($b) -replace '[+/=]','x'))"
)
if not exist "%PWFILE%" (
  echo [error] Could not generate a password file. Create "%PWFILE%" yourself
  echo containing a strong password ^(no trailing newline^) and run this again.
  exit /b 1
)

:create_secret
call "%GCLOUD%" secrets create "%SECRET%" --project "%PROJECT%" --replication-policy automatic --data-file "%PWFILE%"
if errorlevel 1 (
  echo [error] Creating the secret failed.
  exit /b 1
)
echo Secret created. The sign-in password is saved in "%PWFILE%" ^(not shown here^).
goto grant

:secret_exists
echo Secret %SECRET% already exists - keeping it.
if not exist "%PWFILE%" (
  echo Note: no local copy at "%PWFILE%". To save one without showing it:
  echo   "%GCLOUD%" secrets versions access latest --secret %SECRET% --project %PROJECT% --out-file "%PWFILE%"
)

:grant
rem ---------- 2. Let the runtime service account read the secret ----------
call "%GCLOUD%" secrets add-iam-policy-binding "%SECRET%" --project "%PROJECT%" --member "serviceAccount:%SA%" --role "roles/secretmanager.secretAccessor" --quiet >nul
if errorlevel 1 (
  echo [error] Could not grant secretAccessor to %SA%.
  exit /b 1
)
echo Granted roles/secretmanager.secretAccessor on %SECRET% to %SA%.

rem ---------- 3. Build from source and deploy ----------
call "%GCLOUD%" run deploy "%SERVICE%" --project "%PROJECT%" --source . --region "%REGION%" --service-account "%SA%" --allow-unauthenticated --set-secrets "APP_PASSWORD=%SECRET%:latest" --set-env-vars "GSC_SITE_URL=%GSC_SITE_URL%,GA4_PROPERTY_ID=%GA4_PROPERTY_ID%,MERCHANT_ID=%MERCHANT_ID%,SERVICE_ACCOUNT_EMAIL=%SA%" --memory 512Mi --cpu 1 --min-instances 0 --max-instances 3 --timeout 120 --quiet
if errorlevel 1 (
  echo [error] Deploy failed - see the messages above.
  exit /b 1
)

for /f "usebackq delims=" %%U in (`call "%GCLOUD%" run services describe "%SERVICE%" --project "%PROJECT%" --region "%REGION%" --format "value(status.url)"`) do set "URL=%%U"
echo.
echo ============================================================
echo  Dashboard deployed: %URL%
echo  Sign in with the password in "%PWFILE%"
echo ============================================================
endlocal
