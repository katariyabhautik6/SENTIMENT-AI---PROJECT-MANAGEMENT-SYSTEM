# SENTIMENT AI — Project Management System (PMS)

Enterprise full-stack Project Management System built across 5 phases with **React + TypeScript + Vite + Tailwind CSS + Recharts + dnd-kit + Socket.IO Client** on the frontend, and **Node.js + Express + TypeScript + MongoDB/Mongoose + Socket.IO + PDFKit** on the backend.

## Architecture Overview

- **Frontend (`/src`)**:
  - `app/`: Router (`routes.tsx`) & Application shell (`App.tsx`) with `QueryClientProvider`, `AuthProvider`, `RealtimeProvider`, and `DashboardProvider`.
  - `components/`: Reusable SaaS design system (`Modal`, `Dropdown`, `SearchInput`, `PageHeader`, `Badge`), layout (`Sidebar`, `Header` with `Ctrl+K` Global Search, `MainLayout`), Dashboard charts, and `DndKanbanBoard`.
  - `pages/`: Executive Dashboard, My Workspace, Projects & Templates, Tasks & Kanban, Daily Work Reports, Time Tracking, Calendar, Discussions & Announcements, Central Files & Documents, Real-time Notification Center, Activity Center, Reports & Analytics (with CSV/PDF exports), Employees, Teams, Departments, Roles & Permissions, Audit Logs, and User/Admin Settings (with Light `#F8FAFC` default and Dark theme toggle).
- **Backend (`/server/src`)**:
  - `models/`: Mongoose schemas (`User`, `Role`, `Department`, `Team`, `Project`, `ProjectMember`, `ProjectTemplate`, `ProjectActivity`, `ProjectDiscussion`, `ProjectTask`, `TaskSubtask`, `TaskComment`, `TaskActivity`, `DailyWorkReport`, `TimeEntry`, `Attachment`, `Notification`, `Announcement`, `WorkspaceSettings`, `AuditLog`, `PasswordResetToken`, `RefreshToken`).
  - `middleware/`: Cookie JWT authentication (`requireAuth`, `requirePermissions`), Zod body validation (`validateBody`), Helmet, strict CORS, rate limiting, and NoSQL/Origin security sanitizer (`securitySanitizerMiddleware`).
  - `services/`: RBAC/visibility access guards (`projectAccess.ts`, `taskAccess.ts`), real-time Socket.IO dispatcher (`realtime.ts`), and storage abstraction (`storage.ts`).
  - `routes/`: Modular REST routers mounted under `/api/*`.

## Environment Variables

Copy `.env.example` to `.env` in the workspace root:

| Variable | Description | Example |
|---|---|---|
| `NODE_ENV` | Runtime environment (`development` or `production`) | `development` |
| `PORT` | Express API + Socket.IO port | `5000` |
| `CLIENT_ORIGIN` | Allowed frontend origin(s) for CORS & Origin checks | `http://localhost:5173` |
| `AUTH_BYPASS` | Local preview bypass (forced disabled when `NODE_ENV=production`) | `false` |
| `MONGODB_URI` | MongoDB connection URI (Local or MongoDB Atlas SRV) | `mongodb://127.0.0.1:27017/sentiment_ai_pms` |
| `JWT_ACCESS_SECRET` | 64+ char random hex secret for access tokens | — |
| `JWT_REFRESH_SECRET` | 64+ char random hex secret for refresh tokens | — |
| `STORAGE_DRIVER` | `'local'` (dev) or `'s3'` (cloud object storage) | `local` |
| `S3_BUCKET` / `S3_REGION` / `S3_ENDPOINT` | Cloud object storage config when `STORAGE_DRIVER=s3` | — |
| `INITIAL_ADMIN_*` | Credentials used by `npm run setup:admin` | — |
| `VITE_API_BASE_URL` | Frontend REST base path/URL | `/api` |
| `VITE_SOCKET_URL` | Optional dedicated Socket.IO origin in split deployments | `""` |

## Local Development Setup

1. **Install dependencies**:
   ```bash
   npm install
   npm --prefix server install
   ```
2. **Ensure MongoDB is running** on `127.0.0.1:27017` (or set `MONGODB_URI` to MongoDB Atlas).
3. **Seed roles, permissions, and initial Admin account**:
   ```bash
   npm run setup:admin
   ```
4. **Start backend and frontend** (two terminals):
   ```bash
   npm run dev:server
   npm run dev
   ```

## MongoDB Atlas, Indexes & Backup Strategy

- **Indexes**: All Mongoose schemas declare single-field, compound, and text indexes (`projectCode`, `taskKey`, `recipientId+read+createdAt`, `discussionTextIndex`, `projectId+status`, etc.). Mongoose auto-syncs indexes in development; in production run `autoIndex: true` during schema migration windows or deploy index definitions before traffic shifts.
- **Backups & Restore**:
  - Enable **Continuous Cloud Backup / Automated Snapshots** on MongoDB Atlas (daily snapshots + point-in-time recovery oplog).
  - Manual logical backup / restore via `mongodump` and `mongorestore`:
    ```bash
    mongodump --uri="$MONGODB_URI" --archive=sentiment_ai_pms_$(date +%F).gz --gzip
    mongorestore --uri="$MONGODB_URI" --archive=sentiment_ai_pms_YYYY-MM-DD.gz --gzip
    ```

## Cloud File Storage

- Files never store raw binary blobs in MongoDB (`Attachment` stores `storageKey`, `fileName`, `mimeType`, `fileSize`, `projectId`, `taskId`).
- Set `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION`, and `S3_ENDPOINT` for private bucket storage (AWS S3 / Cloudflare R2). Downloads and previews pass through `GET /api/attachments/:id`, which enforces `canViewProject(auth, project)` before serving bytes or issuing signed URLs.

## Cloud Deployment

- **Frontend (Vercel)**: `vercel.json` is preconfigured (`npm run build`, output `dist`, SPA rewrites excluding `/api/*` and `/socket.io/*`). Configure `VITE_API_BASE_URL` and `VITE_SOCKET_URL` to point to your backend service URL if hosted on separate domains.
- **Backend (Render / Railway)**: `render.yaml` defines the Node service (`rootDir: server`, `npm install && npm run build`, `npm run start`, health check `/api/health`). Ensure `NODE_ENV=production`, `AUTH_BYPASS=false`, and `CLIENT_ORIGIN` matches your deployed Vercel URL.

## Verification & Test Suites

```bash
npm run build
npm run build:server
npm run test:api
npm run test:projects
npm run test:phase4
npm run test:phase5
```
