# Majitrack

Water shortage tracking application built with React and TypeScript.

## Project layout

- `frontend/` — React, TypeScript, and Vite application. The workspace screens and landing page live in `src/main.tsx` and `src/Landing.tsx`, with shared styling in `src/styles.css`.
- `backend/` — TypeScript API service using Express. The API entry point and SQLite setup live in `src/index.ts`.

## Setup

Install Node.js, then run `npm install` at the repository root. Copy each `.env.example` to `.env` if you need to customize local settings.

Run both apps with `npm run dev`. The frontend uses port 5173 and the API uses port 3000. Check `http://localhost:3000/api/health` to verify the API is running.

Use `npm run typecheck` and `npm run build` from the root to validate the workspaces.
