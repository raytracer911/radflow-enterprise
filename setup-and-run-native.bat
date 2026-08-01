@echo off
echo ===================================================
echo RadFlow Enterprise Native Local Setup & Run Script
echo ===================================================
echo.
echo This script will set up and start the full RadFlow stack (PostgreSQL, Redis,
echo NestJS backend, and Next.js PWA frontend) natively on Windows WITHOUT Docker.
echo It utilizes the self-contained portable database directories included in the repo.
echo.

REM 1. Verify Local Binaries
echo [1/5] Verifying local portable databases...
if not exist "local-db\postgres\pgsql\bin\postgres.exe" (
    echo [ERROR] PostgreSQL portable binary not found at local-db\postgres\pgsql\bin\postgres.exe
    pause
    exit /b 1
)
if not exist "local-db\redis\redis-server.exe" (
    echo [ERROR] Redis portable binary not found at local-db\redis\redis-server.exe
    pause
    exit /b 1
)
echo Portable binaries verified successfully.

REM 2. Start PostgreSQL and Redis in the background
echo.
echo [2/5] Starting local PostgreSQL and Redis servers...
echo Starting PostgreSQL on port 61214...
start "RadFlow-PostgreSQL" /min "local-db\postgres\pgsql\bin\postgres.exe" -D local-db\postgres\data

echo Starting Redis on port 6379...
start "RadFlow-Redis" /min "local-db\redis\redis-server.exe" local-db\redis\redis.windows.conf

REM Wait for databases to initialize
timeout /t 5 /nobreak >nul

REM 3. Setup Env Files
echo.
echo [3/5] Configuring environment files...
copy /y backend\.env.example backend\.env >nul 2>nul
echo DATABASE_URL="postgres://postgres:postgres@127.0.0.1:61214/template1?sslmode=disable&connection_limit=10&connect_timeout=0&max_idle_connection_lifetime=0&pool_timeout=0&socket_timeout=0" > backend\.env
echo PORT=3001 >> backend\.env
echo JWT_SECRET=radflow-dev-jwt-secret-key-2024 >> backend\.env
echo REDIS_HOST=127.0.0.1 >> backend\.env
echo REDIS_PORT=6379 >> backend\.env
echo FCM_KEY=firebase-cloud-messaging-mock-key >> backend\.env
echo NODE_ENV=development >> backend\.env

echo NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1 > frontend\.env.local
echo NEXT_PUBLIC_WS_URL=http://localhost:3001 >> frontend\.env.local
echo Environment files updated.

REM 4. Database Setup & Migrations
echo.
echo [4/5] Running database migrations & seeds...
echo Checking for template1 database...
"local-db\postgres\pgsql\bin\createdb.exe" -p 61214 -U postgres template1 2>nul

echo Installing backend dependencies...
cd backend
call npm install
echo Running Prisma migrations...
call npx prisma migrate dev --name init
echo Seeding initial clinical operations datasets...
call npm run seed
cd ..

REM 5. Run Apps
echo.
echo [5/5] Launching Frontend and Backend dev servers...
start cmd /k "echo Starting RadFlow NestJS Backend... && cd backend && npm run start:dev"
start cmd /k "echo Starting RadFlow Next.js Frontend... && cd frontend && npm run dev"

echo.
echo ===================================================
echo Setup Complete!
echo Next.js Frontend is starting at: http://localhost:3000
echo NestJS Backend is starting at:  http://localhost:3001
echo ===================================================
echo.
pause
