@echo off
echo ===================================================
echo RadFlow Enterprise Native Local Startup (v1.0)
echo ===================================================
echo.

REM 1. Check Node.js version
echo Checking Node.js version...
node --version >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js is not installed or not in PATH. Please install Node.js.
    pause
    exit /b 1
)

REM 2. Verify/Start Redis on 6379 using RESP PING-PONG check
echo Verifying Redis status on port 6379...
powershell -Command "$c = New-Object System.Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1', 6379); $s = $c.GetStream(); $w = New-Object System.IO.StreamWriter($s); $r = New-Object System.IO.StreamReader($s); $w.WriteLine('PING'); $w.Flush(); $res = $r.ReadLine(); $c.Close(); if ($res -eq '+PONG') { exit 0 } else { exit 1 } } catch { exit 1 }"
if %ERRORLEVEL% EQU 0 (
    echo Redis is already running on port 6379 and responding to PING.
) else (
    echo Redis is down or not responding. Starting portable local Redis server...
    if not exist "local-db\redis\redis-server.exe" (
        echo [ERROR] Redis portable binary not found at local-db\redis\redis-server.exe
        pause
        exit /b 1
    )
    start "RadFlow-Redis" /min "local-db\redis\redis-server.exe" local-db\redis\redis.windows.conf
    echo Waiting for Redis to accept connections and respond to PING...
    powershell -Command "for ($i=0; $i -lt 30; $i++) { try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 6379); $s = $c.GetStream(); $w = New-Object System.IO.StreamWriter($s); $r = New-Object System.IO.StreamReader($s); $w.WriteLine('PING'); $w.Flush(); $res = $r.ReadLine(); $c.Close(); if ($res -eq '+PONG') { exit 0 } } catch {} Start-Sleep -Seconds 1 }; exit 1"
    if %ERRORLEVEL% NEQ 0 (
        echo [ERROR] Redis failed to start or port 6379 is blocked.
        pause
        exit /b 1
    )
    echo Redis is ready.
)

REM 3. Verify/Start PostgreSQL on 61214
echo.
echo Verifying PostgreSQL status on port 61214...
powershell -Command "try { $s = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 61214); if ($s.Connected) { $s.Close(); exit 0 } } catch { exit 1 }"
if %ERRORLEVEL% EQU 0 (
    echo PostgreSQL is already running on port 61214.
) else (
    echo PostgreSQL is down. Starting portable local PostgreSQL server...
    if not exist "local-db\postgres\pgsql\bin\postgres.exe" (
        echo [ERROR] PostgreSQL portable binary not found at local-db\postgres\pgsql\bin\postgres.exe
        pause
        exit /b 1
    )
    start "RadFlow-PostgreSQL" /min "local-db\postgres\pgsql\bin\postgres.exe" -D local-db\postgres\data
    echo Waiting for PostgreSQL to accept connections...
    powershell -Command "for ($i=0; $i -lt 30; $i++) { try { $s = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 61214); if ($s.Connected) { $s.Close(); exit 0 } } catch {} Start-Sleep -Seconds 1 }; exit 1"
    if %ERRORLEVEL% NEQ 0 (
        echo [ERROR] PostgreSQL failed to start or port 61214 is blocked.
        pause
        exit /b 1
    )
    echo PostgreSQL is ready.
)

REM 4. Copy backend\.env.local to backend\.env
echo.
echo Configuring local environment files...
if not exist "backend\.env.local" (
    echo [ERROR] backend\.env.local missing. Please recreate it.
    pause
    exit /b 1
)
copy /y backend\.env.local backend\.env >nul
echo NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1 > frontend\.env.local
echo NEXT_PUBLIC_WS_URL=http://localhost:3001 >> frontend\.env.local

REM 5. Check dependencies using LastWriteTime matching
echo.
echo Checking backend dependencies...
cd backend
powershell -Command "if (!(Test-Path node_modules) -or ((Get-Item package-lock.json).LastWriteTime -gt (Get-Item node_modules).LastWriteTime)) { exit 1 } else { exit 0 }"
if %ERRORLEVEL% NEQ 0 (
    echo Backend dependencies are outdated or missing. Running npm install...
    call npm install
) else (
    echo Backend dependencies are up to date.
)

echo Checking frontend dependencies...
cd ..\frontend
powershell -Command "if (!(Test-Path node_modules) -or ((Get-Item package-lock.json).LastWriteTime -gt (Get-Item node_modules).LastWriteTime)) { exit 1 } else { exit 0 }"
if %ERRORLEVEL% NEQ 0 (
    echo Frontend dependencies are outdated or missing. Running npm install...
    call npm install
) else (
    echo Frontend dependencies are up to date.
)
cd ..

REM 6. Verify Database connectivity
echo.
cd backend
echo Verifying local database connectivity...
node -r dotenv/config -e "const { Client } = require('pg'); new Client({ connectionString: process.env.DATABASE_URL }).connect().then(() => process.exit(0)).catch(() => process.exit(1))"
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Local PostgreSQL database is not reachable. Please check database logs.
    cd ..
    pause
    exit /b 1
)

REM 7. Apply migrations cleanly
echo Deploying database migrations...
call npx prisma migrate deploy
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Prisma migrations failed to deploy.
    cd ..
    pause
    exit /b 1
)

REM 8. Generate Prisma client
echo Generating Prisma Client...
call npx prisma generate

REM 9. Seed database (standardized Prisma seeding)
echo Seeding database with operations datasets...
call npx prisma db seed
cd ..

REM 10. Start Apps in background
echo.
echo Launching Backend and Frontend dev servers...
start "RadFlow-Backend-Dev" /min cmd /c "cd backend && npm run start:dev"
start "RadFlow-Frontend-Dev" /min cmd /c "cd frontend && npm run dev"

REM 11. Poll health endpoints
echo Waiting for NestJS Backend to be healthy at http://localhost:3001/api/v1/health...
powershell -Command "for ($i=0; $i -lt 60; $i++) { try { $r = Invoke-WebRequest -Uri 'http://localhost:3001/api/v1/health' -UseBasicParsing; if ($r.StatusCode -eq 200) { exit 0 } } catch {} Start-Sleep -Seconds 1 }; exit 1"
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] NestJS Backend failed to respond or is unhealthy.
    pause
    exit /b 1
)

echo Waiting for Next.js Frontend to be healthy at http://localhost:3000...
powershell -Command "for ($i=0; $i -lt 60; $i++) { try { $r = Invoke-WebRequest -Uri 'http://localhost:3000' -UseBasicParsing; if ($r.StatusCode -eq 200) { exit 0 } } catch {} Start-Sleep -Seconds 1 }; exit 1"
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Next.js Frontend failed to respond or is unhealthy.
    pause
    exit /b 1
)

REM 12. Version and Health summary
echo.
for /f "tokens=*" %%i in ('node -v') do set NODE_VERSION=%%i
for /f "tokens=3" %%i in ('npx --prefix backend prisma --version ^| findstr /b /c:"prisma "') do set PRISMA_VERSION=%%i

echo ===================================================
echo           RadFlow Development Ready (v1.0)
echo ===================================================
echo Environment : Local Development
echo.
echo Node        : %NODE_VERSION%
echo Prisma      : %PRISMA_VERSION%
echo NestJS      : Running ✅
echo Next.js     : Running ✅
echo.
echo Database    : Connected ✅
echo Redis       : Connected ✅
echo.
echo Backend     : http://localhost:3001
echo Frontend    : http://localhost:3000
echo ===================================================
echo.
pause
