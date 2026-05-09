@echo off
REM ─────────────────────────────────────────────────────────────────────────────
REM  SysFit — Full release APK build pipeline
REM  Run this from the project root: .\release-apk.bat
REM ─────────────────────────────────────────────────────────────────────────────

echo.
echo [1/3] Building web assets...
call npm run build
if %errorlevel% neq 0 (
    echo ERROR: npm run build failed. Aborting.
    exit /b %errorlevel%
)

echo.
echo [2/3] Syncing web assets to Android project...
call npx cap sync android
if %errorlevel% neq 0 (
    echo ERROR: cap sync android failed. Aborting.
    exit /b %errorlevel%
)

echo.
echo [3/3] Building signed release APK...
cd android
call gradlew.bat assembleRelease
if %errorlevel% neq 0 (
    echo ERROR: Gradle build failed. Aborting.
    cd ..
    exit /b %errorlevel%
)
cd ..

echo.
echo ─────────────────────────────────────────────────────────────────────────────
echo  BUILD COMPLETE
echo  APK location: android\app\build\outputs\apk\release\app-release.apk
echo ─────────────────────────────────────────────────────────────────────────────
echo.
