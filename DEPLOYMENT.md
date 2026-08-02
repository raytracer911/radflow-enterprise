# 🌍 RADFLOW Enterprise - Cloud Deployment Guide (100% Free)

This guide walks you through deploying **RADFLOW Enterprise** online for free using **Render** (Backend), **Vercel** (Frontend), and **Neon** (PostgreSQL Database).

---

## 🏗️ Deployment Architecture

```
                       ┌─────────────────────────┐
                       │  Vercel (Frontend App)  │
                       │  Next.js 16 Web Console │
                       └────────────┬────────────┘
                                    │ HTTPS API Calls
                                    ▼
                       ┌─────────────────────────┐
                       │  Render (Backend App)   │
                       │  NestJS Enterprise API  │
                       └────────────┬────────────┘
                                    │ SSL Connection
                                    ▼
                       ┌─────────────────────────┐
                       │ Neon Cloud PostgreSQL   │
                       │ Serverless Database     │
                       └─────────────────────────┘
```

---

## 📍 Step 1: Deploy Backend to Render (Free)

1. Go to **[dashboard.render.com](https://dashboard.render.com)** and sign in with GitHub.
2. Click **New +** ➔ **Blueprints**.
3. Connect your repository **`raytracer911/radflow-enterprise`**.
4. Render will automatically detect `render.yaml` and configure:
   - **Service**: `radflow-backend`
   - **Root Directory**: `backend`
   - **Database Connection**: Linked to Neon PostgreSQL
5. Click **Apply**.
6. Once deployed, copy your Render Backend URL (e.g. `https://radflow-backend.onrender.com`).

---

## 📍 Step 2: Deploy Frontend to Vercel (Free)

1. Go to **[vercel.com/new](https://vercel.com/new)** and log in with GitHub.
2. Import **`raytracer911/radflow-enterprise`**.
3. Select **Framework Preset**: `Next.js`.
4. Set **Root Directory**: `frontend`.
5. Expand **Environment Variables** and add:
   - **Key**: `NEXT_PUBLIC_API_URL`
   - **Value**: `https://radflow-backend.onrender.com/api/v1` *(Replace with your Render URL)*
6. Click **Deploy**.
7. Vercel will generate your live public URL (e.g. `https://radflow-enterprise.vercel.app`).

---

## 🔐 Default Access Credentials

Once deployed, anyone can access the app with the pre-seeded admin account:
- **Username**: `admin`
- **Password**: `Password123!`
