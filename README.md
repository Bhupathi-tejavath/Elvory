# ✨ Elvory – Modern Task Management Platform

**Go beyond traditional To-Do apps. Plan smarter. Collaborate better. Achieve more.**

Elvory is a modern, feature-rich task management platform designed to simplify personal productivity and team collaboration. It combines intelligent task organization, group-based task management, real-time notifications, email reminders, and productivity analytics in one unified workspace.

Whether you are managing daily activities or collaborating with a team, Elvory helps you stay organized, focused, and on track.

---

## 🚀 Key Features

### 📋 Personal Task Management
- Create, update, delete, and organize tasks.
- Set priorities, categories, deadlines, and reminders.
- Manage recurring tasks and subtasks.
- Track task completion and progress.
- Search, filter, and sort tasks.
- Organize tasks using list, Kanban, and calendar views.

### 👥 Group-Based Task Management
- Create and manage collaborative workspaces.
- Invite members through email or username.
- Assign tasks to individual team members.
- Manage workspace roles and permissions.
- Collaborate through task comments and activity updates.
- Track team progress and task completion.

### 🔔 Smart Notification System
- Real-time in-app notifications.
- Browser and Android push notifications using Firebase Cloud Messaging (FCM).
- Email notifications and reminders.
- Task assignment and deadline alerts.
- Overdue task notifications.
- Group invitation notifications.
- Daily reminders and weekly productivity summaries.

### 📊 Productivity Tracking
- GitHub-style yearly activity heatmap.
- Daily task completion statistics.
- Current and longest productivity streaks.
- Active days and completion percentages.
- Detailed daily activity history.
- Personal productivity insights.

### 🔐 Authentication & Security
- User registration and login.
- Secure password hashing.
- JWT-based authentication.
- Email verification.
- Forgot and reset password functionality.
- Role-based access control.
- Dedicated administrator account and dashboard.

### ⚙️ Additional Features
- Responsive design for mobile, tablet, and desktop.
- Light and dark themes.
- User profile and account settings.
- Task history and activity tracking.
- Centralized notification preferences.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React.js, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Authentication | JWT, bcrypt |
| Real-time communication | Socket.IO |
| Push notifications | Firebase Cloud Messaging |
| Email services | Nodemailer, Gmail SMTP |
| Background jobs | Redis, BullMQ |
| Frontend deployment | Vercel |
| Backend deployment | Render |
| Database hosting | MongoDB Atlas |
| Redis hosting | Upstash |

---

## 📁 Project Structure

```text
elvory/
│
├── client/                 # React frontend
│   ├── public/
│   └── src/
│       ├── assets/
│       ├── components/
│       ├── context/
│       ├── hooks/
│       ├── pages/
│       ├── services/
│       ├── utils/
│       └── App.jsx
│
├── server/                 # Node.js backend
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── utils/
│   └── server.js
│
├── .gitignore
└── README.md
```

*The structure may evolve as the application develops.*

---

## 💻 Installation and Setup

### Prerequisites

- Node.js and npm
- MongoDB (local or MongoDB Atlas)
- Redis (if background jobs are enabled)
- Firebase project (for push notifications)

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/elvory.git
cd elvory
```

### 2. Install frontend dependencies

```bash
cd client
npm install
```

### 3. Install backend dependencies

```bash
cd ../server
npm install
```

### 4. Configure environment variables

Create `.env` files in the appropriate frontend and backend directories.

**Frontend (`client/.env`):**

```env
VITE_API_URL=http://localhost:5000/api

VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_VAPID_KEY=
```

**Backend (`server/.env`):**

```env
PORT=5000
NODE_ENV=development

MONGO_URI=

JWT_SECRET=
CLIENT_URL=http://localhost:5173

REDIS_URL=

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
EMAIL_FROM=
# Optional HTTPS fallback if cloud host blocks outbound SMTP ports:
# RESEND_API_KEY=
# BREVO_API_KEY=

FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
```

Use your own credentials. Never commit `.env` files or private keys to GitHub.

### 5. Run the application

Start the backend:

```bash
cd server
npm run dev
```

Start the frontend in another terminal:

```bash
cd client
npm run dev
```

Open the local frontend URL shown by Vite in your browser.

---

## 🌐 Deployment Architecture

Elvory is designed for cloud deployment:

- **Frontend:** Vercel
- **Backend API:** Render
- **Database:** MongoDB Atlas
- **Redis:** Upstash
- **Push notifications:** Firebase Cloud Messaging
- **Email:** Nodemailer with SMTP

Production credentials and environment variables should be configured through the respective hosting platforms.

---

## 🔒 Security

- Password hashing and secure authentication.
- Protected API endpoints.
- Input validation and error handling.
- Rate limiting and security headers.
- Environment-based secret management.
- Role-based authorization.
- Secure notification token management.

---

## 🎯 Project Vision

Elvory aims to transform task management from simple checklist tracking into a complete productivity and collaboration experience. By combining personal organization, team coordination, automated reminders, and meaningful productivity insights, it helps users turn everyday plans into consistent achievements.

**Elvory – Organize Your Work. Empower Your Progress.**

---

## 📄 License

This project is currently maintained as a personal development project. Add a license file if you intend to distribute it under an open-source license.

---

**Developed with ❤️ by the Elvory Team**