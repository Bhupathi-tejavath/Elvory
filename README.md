# TaskFlow — Smart Task & Productivity Management Platform

**TaskFlow** is a full-stack MERN (MongoDB, Express.js, React.js + Vite, Node.js) productivity platform combining personal task management, GitHub-style yearly contribution heatmaps & streak tracking, real-time collaborative group workspaces via Socket.IO, multi-channel notifications, and a single-administrator governance console.

---

## Core Capabilities

- **Authentication & Single-Admin RBAC**:
  - Registration, login/logout, email verification, forgot/reset password, JWT access + rotating refresh tokens (with reuse detection and HTTP-only cookies), and `bcryptjs` password hashing.
  - Enforced **single administrator** account provisioned exclusively via environment variables (`server/scripts/createAdmin.js`) and backed by a MongoDB partial unique index on `{ role: 'admin' }`. Public admin registration and role self-promotion are strictly blocked.
- **Personal Task Management**:
  - Create, edit, delete, toggle tasks with priorities (`low`, `medium`, `high`, `critical`), categories, tags, start/due/deadline dates, recurring rules (`daily`, `weekly`, `monthly`, `custom`), file attachments, and relational `SubTask` checklists with automatic completion percentage tracking.
  - List, Kanban, Schedule, and Calendar views with search, filter, and sort.
- **GitHub-Style Contribution Heatmap & Streaks**:
  - Full 365/366-day leap-year-aware calendar grid in each user's IANA timezone, excluding future dates.
  - 6-tier color intensity scale (`0%`, `1–25%`, `26–50%`, `51–75%`, `76–99%`, `100%` highlighted green).
  - Current streak, longest streak, active days, completed tasks, 100% perfect days, consistency score, monthly/yearly filters, and clickable day activity inspector.
- **Collaborative Group Workspaces**:
  - Create private/invite-only groups, invite members by email or username, accept/reject invitations, manage `owner` / `admin` / `member` roles, assign shared tasks, post comments, upload attachments, view member contributions, and sync live via Socket.IO.
- **Centralized Multi-Channel Notification System**:
  - Supports in-app (Socket.IO via Redis pub/sub), email (Nodemailer), SMS (Twilio), WhatsApp Business Cloud API (Meta templates + webhooks), and Push (Firebase Cloud Messaging for Android & Desktop Web).
  - Powered by **BullMQ + Redis** (`server/workers/notificationWorker.js` running as a separate worker process) for delayed deadline reminders, overdue alerts, timezone-aware daily reminders, and weekly productivity summaries with automatic retries, `idempotencyKey` channel logs, and `dedupKey` duplicate prevention.
- **Admin Dashboard**:
  - Platform KPIs, 7-day trend chart, user suspension/reactivation, platform activity logs, notification delivery stats, global category management, content report moderation, and application settings.

---

## Project Structure

```text
├── client/                 # React + Vite + Tailwind CSS + Redux Toolkit frontend
│   ├── public/
│   │   ├── firebase-messaging-sw.js # Firebase Cloud Messaging background service worker
│   │   └── sw.js           # Legacy Web Push service worker
│   └── src/
│       ├── components/     # Common UI, ContributionHeatmap, DayActivityPanel, TaskModal
│       ├── context/        # ThemeContext, SocketContext, ToastContext
│       ├── features/       # Redux slices (auth, notifications)
│       ├── layouts/        # Responsive AppLayout with header Notification Center popover
│       ├── pages/          # Landing, Auth, Dashboard, Tasks, Calendar, Contributions, Groups, Notifications, Settings, Admin
│       ├── services/       # Axios JWT refresh client & Firebase FCM client SDK
│       └── store/          # Redux store
├── server/                 # Node.js + Express + Mongoose + Socket.IO backend
│   ├── config/             # Environment loader, MongoDB & Redis connections
│   ├── controllers/        # Auth, Task, Category, Analytics, Group, Notification, Admin
│   ├── jobs/               # BullMQ repeatable scheduler bootstrap
│   ├── middleware/         # JWT auth, RBAC, Zod validation, Multer uploads, error handler
│   ├── models/             # 16 Mongoose schemas (including Notification, NotificationPreference, DeviceToken, NotificationLog)
│   ├── queues/             # BullMQ queue & delayed task reminder scheduler
│   ├── routes/             # Express route definitions
│   ├── scripts/            # createAdmin.js & seed.js
│   ├── services/           # Email, Notification dispatcher, FCM/Twilio/WhatsApp providers, Task, Analytics, Activity
│   ├── sockets/            # Socket.IO JWT auth & Redis pub/sub cross-process room manager
│   ├── tests/              # Unit, integration & multi-channel notification tests (node:test + supertest)
│   ├── utils/              # Date/timezone helpers, tokens, sanitizer, AppError
│   ├── validators/         # Zod request schemas
│   └── workers/            # Standalone BullMQ notificationWorker.js process
├── .env.example
├── client/.env.example
├── docker-compose.yml      # Redis + API + separate Worker (reuses existing MongoDB; NO second MongoDB container)
├── ecosystem.config.cjs    # PM2 configuration for API + separate Worker process
├── package.json
└── README.md
```

---

## Installation & Execution

### 1. Prerequisites
- **Node.js** `>= 20.x`
- **MongoDB** `>= 6.x` (local instance or Docker)

### 2. Configure Environment & Database (`MONGO_URI`)
```bash
cp .env.example .env
```

TaskFlow uses a single unified Mongoose connection implementation ([`server/config/db.js`](server/config/db.js)) driven by `MONGO_URI` in both local development and production, with credential masking, connection lifecycle listeners, and error diagnostics.

#### Option A — Local Development (Existing Docker MongoDB)
If you already run a shared MongoDB Docker container (for example, `codebattle-mongodb` on `127.0.0.1:27017`), point `MONGO_URI` to that container using a dedicated database name (`taskflow`) so other project databases remain completely isolated:

```env
# With MongoDB authentication enabled (typical Docker root user):
MONGO_URI=mongodb://<username>:<password>@127.0.0.1:27017/taskflow?authSource=admin

# Without authentication:
# MONGO_URI=mongodb://127.0.0.1:27017/taskflow
```

> Do **not** spin up a duplicate MongoDB container or reuse another project's database name. MongoDB will automatically create the `taskflow` database on first write inside your existing container.

#### Option B — Production Deployment (MongoDB Atlas)
1. Create a cluster in **MongoDB Atlas** and configure a dedicated database user with `readWrite` permissions on the `taskflow` database.
2. Under **Network Access**, allow your production server IP addresses (or configure VPC peering / PrivateLink).
3. Copy the SRV connection string from Atlas and set `MONGO_URI` in your production host's environment variables (never commit credentials to Git):

```env
NODE_ENV=production
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/taskflow?retryWrites=true&w=majority&appName=TaskFlow
```

Also configure `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, the single administrator credentials (`ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`), Redis (`REDIS_HOST`/`REDIS_PORT` or `REDIS_URL`), and notification providers (`SMTP_*`, `FIREBASE_*`, `VITE_FIREBASE_*`, `TWILIO_*`, `WHATSAPP_*`).

#### Redis Setup (Separate from Existing Docker MongoDB)
TaskFlow uses **Redis** for BullMQ background notification jobs and Socket.IO cross-process pub/sub. Never spin up a duplicate MongoDB container.

```bash
# Start ONLY Redis (reusing your existing MongoDB container):
docker compose up -d redis

# Or run API + standalone Worker + Redis via Docker Compose (points to existing host MongoDB or Atlas):
docker compose up -d
```

#### Separate Production Worker Process
In production, set `RUN_EMBEDDED_WORKER=false` on the API server and run `notificationWorker.js` as a dedicated process:

```bash
# Terminal 1 — Express API + Socket.IO server
npm start --prefix server

# Terminal 2 — Standalone BullMQ notification worker
npm run worker --prefix server

# Or using PM2:
pm2 start ecosystem.config.cjs
```

### Notification Provider Environment Variables & External Requirements

| Provider | Environment Variables | External Setup / Approvals Required |
| :--- | :--- | :--- |
| **Nodemailer (Email)** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Valid SMTP server credentials (e.g., Postmark, SendGrid, AWS SES, Gmail App Password, or Ethereal for staging). |
| **Firebase Cloud Messaging (Push)** | Server: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (or `FIREBASE_SERVICE_ACCOUNT_JSON`)<br>Client (`client/.env`): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY` | Firebase project with Cloud Messaging enabled, Web Push certificate (VAPID key pair), Android `google-services.json` (for native Android client), and Service Account JSON key. Desktop/Android web push requires HTTPS in production (`localhost` allowed in dev). |
| **Twilio (SMS)** | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `TWILIO_WEBHOOK_URL` | Active Twilio account, SMS-capable phone number (E.164), A2P 10DLC / carrier registration (region-dependent), and public HTTPS URL pointing to `/api/notifications/webhooks/twilio`. |
| **Meta WhatsApp Cloud API** | `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_TEMPLATE_DEADLINE`, `WHATSAPP_TEMPLATE_DAILY`, `WHATSAPP_TEMPLATE_GENERAL`, `WHATSAPP_TEMPLATE_LANGUAGE` | Meta Developer App with WhatsApp product, verified Business Portfolio & phone number, permanent System User access token, webhook subscription (`messages`) pointing to `/api/notifications/webhooks/whatsapp`, and **Meta-approved message templates** (3 body text parameters: `{{1}}` user name, `{{2}}` title, `{{3}}` message). |

### 3. Install Dependencies
```bash
npm run install:all
npm install
```

### 4. Provision the Single Admin & Sample Seed Data
```bash
# Create the single administrator account (idempotent)
npm run create-admin

# Seed sample users, categories, 45-day streak history, and a collaborative workspace
npm run seed
```

### 5. Run in Development
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000/api`

### 6. Run Tests & Production Build
```bash
npm test
npm run build
```

---

## API Documentation

Base URL: `/api` (protected routes require `Authorization: Bearer <accessToken>`).

### Auth (`/api/auth`)
- `POST /register` — Register a standard user (`role` is always forced to `user`)
- `POST /login` — Authenticate with email/username & password
- `POST /refresh` — Rotate refresh token & issue a new access token
- `POST /logout` — Revoke refresh token & clear HTTP-only cookie
- `POST /verify-email` — Verify email via verification token
- `POST /resend-verification` — Resend verification email (authenticated)
- `POST /forgot-password` — Request password reset email
- `POST /reset-password` — Reset password using token
- `GET /me` — Get current authenticated user
- `PATCH /profile` — Update name, username, bio, timezone, dailyGoal, phone, whatsappNumber
- `PATCH /password` — Change password

### Tasks & Categories (`/api/tasks`, `/api/categories`)
- `GET /tasks` — List tasks with `scope`, `group`, `view` (`today|pending|completed|overdue|upcoming`), `priority`, `category`, `tag`, `search`, `sortBy`, `sortOrder`, `page`, `limit`
- `POST /tasks` — Create personal or group task (with optional subtasks & recurrence)
- `GET /tasks/:id` — Get task detail with subtasks and comments
- `PATCH /tasks/:id` — Update task fields & sync completion
- `PATCH /tasks/:id/toggle` — Toggle completion & spawn next recurring occurrence if recurring
- `DELETE /tasks/:id` — Delete task, subtasks, and comments
- `POST /tasks/:id/subtasks` — Add checklist item
- `PATCH /tasks/:id/subtasks/:subtaskId` — Update/toggle subtask & recalculate percentage
- `DELETE /tasks/:id/subtasks/:subtaskId` — Remove subtask
- `POST /tasks/:id/attachments` — Upload up to 5 validated attachments
- `GET /categories`, `POST /categories`, `DELETE /categories/:id` — Manage personal/global categories

### Analytics & Streaks (`/api/analytics`)
- `GET /dashboard` — Personal dashboard stats, today's tasks, deadlines, weekly chart, and recent/group activity
- `GET /heatmap?year=2026&month=` — 365/366-day GitHub-style grid, streaks, perfect days, and consistency score
- `GET /day/:dateKey` — Detailed completed tasks, pending tasks, completion %, and activity logs for `YYYY-MM-DD`

### Groups & Collaboration (`/api/groups`)
- `GET /groups` — List workspaces user belongs to
- `POST /groups` — Create a new workspace (creator becomes `owner`)
- `GET /groups/:id` — Get workspace details, members, contribution stats, tasks, invitations, and activity
- `PATCH /groups/:id` — Update workspace settings (`owner` / `admin`)
- `DELETE /groups/:id` — Delete workspace (`owner`)
- `POST /groups/:id/invite` — Invite user by email or username
- `GET /groups/invitations/me` — List pending invitations for current user
- `POST /groups/invitations/:invitationId/respond` — Accept or reject invitation
- `PATCH /groups/:id/members/:userId` — Update member role (`owner`)
- `DELETE /groups/:id/members/:userId` — Remove member or leave group
- `POST /groups/tasks/:taskId/comments` — Add task comment (triggers Socket.IO + notifications)
- `DELETE /groups/comments/:commentId` — Delete comment

### Notifications, Devices, Consent, Webhooks & Reporting (`/api/notifications`)
- `GET /notifications` — Paginated notification history (`unreadOnly`, `page`, `limit`) & unread count
- `GET /notifications/logs` — Per-channel `NotificationLog` delivery history (`pending`, `processing`, `sent`, `delivered`, `failed`, `skipped`)
- `PATCH /notifications/:id/read` & `PATCH /notifications/read-all` — Mark read
- `DELETE /notifications/:id` — Delete notification
- `GET /notifications/preferences` & `PATCH /notifications/preferences` — Manage channels, events, reminder time, lead minutes, weekly summary day, and timezone
- `GET /notifications/devices`, `POST /notifications/devices`, `DELETE /notifications/devices/:id`, `DELETE /notifications/devices/by-token` — Register, validate, list, and remove FCM device tokens (Android & Desktop Browser)
- `POST /notifications/phone/send-code` & `POST /notifications/phone/verify-code` — Twilio SMS 6-digit OTP verification (rate-limited + attempt lockout)
- `POST /notifications/whatsapp/consent` — Explicit Meta WhatsApp opt-in / opt-out consent management
- `POST /notifications/test` — Trigger live multi-channel test notification and inspect real provider logs
- `POST /notifications/webhooks/twilio` — Signature-verified Twilio SMS delivery status callback (`X-Twilio-Signature`)
- `GET /notifications/webhooks/whatsapp` & `POST /notifications/webhooks/whatsapp` — Meta WhatsApp webhook challenge verification & HMAC-SHA256 delivery status webhook (`X-Hub-Signature-256`)
- `POST /notifications/push/subscribe` — Legacy browser Web Push subscription endpoint
- `POST /notifications/report` — Report inappropriate task/comment/group content

### Admin Console (`/api/admin`, Admin role only)
- `GET /overview` — Platform stats & 7-day trend
- `GET /users` & `PATCH /users/:id/status` — Search users & suspend/reactivate accounts
- `GET /activity` — Platform-wide activity audit log
- `GET /notifications` — Channel delivery breakdown & recent dispatches
- `GET /categories`, `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id` — Global categories CRUD
- `GET /reports` & `PATCH /reports/:id` — Moderate reported content
- `GET /settings` & `PATCH /settings` — Configure platform-wide settings
