# 🌍 RADFLOW Enterprise - 100% Free Vercel Cloud Deployment Guide

This guide details how to deploy **RADFLOW Enterprise** (both Backend & Frontend) to **Vercel** for **100% FREE** with **NO credit card and NO payment required**.

---

## 🏗️ Architecture

```
                       ┌─────────────────────────────────────┐
                       │           VERCEL (100% FREE)        │
                       │  No Credit Card / No Server Fees    │
                       └──────────────────┬──────────────────┘
                                          │
                   ┌──────────────────────┴──────────────────────┐
                   ▼                                             ▼
       ┌────────────────────────┐                   ┌────────────────────────┐
       │ RADFLOW Frontend App   │                   │ RADFLOW Backend API    │
       │ Next.js 16 Console     │                   │ NestJS Serverless API  │
       └────────────────────────┘                   └────────────┬───────────┘
                                                                 │
                                                                 ▼
                                                    ┌────────────────────────┐
                                                    │ Neon Cloud PostgreSQL  │
                                                    │ Online Database (24/7) │
                                                    └────────────────────────┘
```

---

## 📍 Step 1: Deploy Backend API to Vercel (100% Free - No Card Required)

1. Open **[vercel.com/new](https://vercel.com/new)** and log in with GitHub.
2. Click **Import** next to `raytracer911/radflow-enterprise`.
3. Configure Project:
   - **Project Name**: `radflow-backend-api`
   - **Framework Preset**: `Other`
   - **Root Directory**: Click `Edit` and select **`backend`**.
4. Expand **Environment Variables** and add:
   - `DATABASE_URL` = `postgresql://<user>:<password>@<ep-pooler-host>.neon.tech/neondb?sslmode=require&channel_binding=require`
   - `JWT_SECRET` = `<replace-with-secure-high-entropy-jwt-secret>`
   - `NODE_ENV` = `production`
5. Click **Deploy**.
6. Copy your Backend URL (e.g. `https://radflow-backend-api.vercel.app`).

---

## 📍 Step 2: Deploy Frontend Console to Vercel (100% Free - No Card Required)

1. Open **[vercel.com/new](https://vercel.com/new)** again.
2. Click **Import** next to `raytracer911/radflow-enterprise`.
3. Configure Project:
   - **Project Name**: `radflow-enterprise`
   - **Framework Preset**: `Next.js`
   - **Root Directory**: Click `Edit` and select **`frontend`**.
4. Expand **Environment Variables** and add:
   - `NEXT_PUBLIC_API_URL` = `https://radflow-backend-api.vercel.app/api/v1` *(Your Vercel Backend URL from Step 1)*
5. Click **Deploy**.
6. Open your live app URL (e.g. `https://radflow-enterprise.vercel.app`).

---

## 🔐 Default Access Credentials

Log in to your live application using the pre-seeded admin credentials:
- **Username**: `admin`
- **Password**: `Password123!`
