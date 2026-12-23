# Majitrack

Water shortage tracking application built with React and TypeScript.

## Project layout

- `frontend/` — React, TypeScript, and Vite application. The workspace screens and landing page live in `src/main.tsx` and `src/Landing.tsx`, with shared styling in `src/styles.css`.
- `backend/` — TypeScript API service using Express. The API entry point and SQLite setup live in `src/index.ts`.

## Setup

Install Node.js, then run `npm install` at the repository root. Copy each `.env.example` to `.env` if you need to customize local settings.

Run both apps with `npm run dev`. The frontend uses port 5173 and the API uses port 3000. Check `http://localhost:3000/api/health` to verify the API is running.

Use `npm run typecheck` and `npm run build` from the root to validate the workspaces.

## Production

Copy `backend/.env.example` to `backend/.env` and set a random JWT secret of at least 32 characters. Set `FRONTEND_ORIGIN` to the exact deployed frontend origin.

For Docker deployment:

```powershell
$env:JWT_SECRET = "replace-with-a-random-secret-at-least-32-characters-long"
$env:BOOTSTRAP_ADMIN_EMAIL = "admin@example.com"
$env:BOOTSTRAP_ADMIN_PASSWORD = "replace-with-a-strong-password"
docker compose up --build
```

The frontend is available on port 80 and proxies `/api` requests to the backend. SQLite data is stored in the `majitrack-data` Docker volume.

Create a database backup from the repository:

```powershell
npm run backup --workspace @majitrack/backend
```
