## 1. Project name and description
**Smart Leave Tracker  and Shift Tracker ** is a workforce-management application for employee administration, leave workflows, shift planning, and rota generation. It provides role-based access for Employees, Managers, and Admins.

## 2. Features and functionality
- JWT sign-in and bcrypt password hashing.
- Leave submission, cancellation, approval, rejection, and CSV export.
- Employee dashboard leave balance with a 40-request calendar-year allowance; each approved leave request across all leave types reduces the remaining balance by one, while employee account access stays Active.
- Shift templates and staffing requirements.
- Draft and published rotas, generated with approved leave, skills, weekly-hour limits, overlapping shifts, and minimum rest time considered.
- Weekly rota generation and automatic publication every Saturday at 18:00 Asia/Kolkata for the next Monday–Sunday; a scheduled run skips publication if an existing published rota overlaps that week. Current rota generation keeps Saturday and Sunday unassigned.
- New active employees are added to applicable current Draft and Published rotas without changing other employees' assignments; deleted employees and their swap references are removed from rotas.
- Employee-by-day rota calendar with shift times, live shift status, leave status, and off-duty days.
- Shift-swap requests from the Swaps page or a published rota. Employees select a published shift and then a different Morning, Afternoon, or Night shift type with an available colleague assigned to that exact shift on the same date; Managers review and approve or reject requests. Emergency requests are prioritized but still require approval and pass the same leave-conflict checks.
- Dashboard summaries and audit events for important operations.
- Responsive layouts for desktop, tablet, and mobile.


## 3. Technologies used

- **Frontend:** React 18, Vite, Axios, Lucide React.
- **Backend:** Node.js, Express, Mongoose, JWT, bcryptjs, node-cron.
- **Database:** MongoDB.
- **Testing:** Vitest and React Testing Library (client); Node.js built-in test runner (server).

## 4. Application architecture

The application uses a client-server architecture:

```text
React + Vite browser application
          |
          | Axios requests to /api
          v
Express REST API
  | JWT authentication and role middleware
  | Controllers for auth, employees, leaves, rotas, and swaps
  | Rota engine, scheduled automation, and audit utility
          |
          v
Mongoose models
          |
          v
MongoDB
```
The frontend is in `client/`; the Express API, controllers, models, and scheduling services are in `server/`.

## 5. Setup and installation

### Requirements

- Node.js `^20.19.0` or `>=22.12.0` (required by the current Vite version).
- npm.
- MongoDB running locally or a MongoDB connection URI.

### Configure and install the backend

From the `slt_updated` project folder, in PowerShell:

```powershell
cd server
Copy-Item .env.example .env
npm install
```
Edit `server/.env` and configure `MONGO_URI`, `JWT_SECRET`, and `CLIENT_URL`. Use a unique, secure JWT secret; for example:

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```
Start MongoDB before launching the API.

### Configure and install the frontend
Open a second PowerShell terminal in the `slt_updated` project folder:
```powershell
cd client
Copy-Item .env.example .env
npm install
```
The client `.env` can set `VITE_API_URL`; its local default is `http://localhost:5000/api`.

## 6. Instructions to run the application
Start the backend from `slt_updated/server`:

```powershell
npm run dev
```
Start the frontend from `slt_updated/client` in a second terminal:

```powershell
npm run dev
```
Open `http://localhost:5173`. The API runs at `http://localhost:5000/api`; its health endpoint is `http://localhost:5000/api/health`.


## 7. Short demonstration
 ![alt text](1.png)
 ![alt text](2.png)
 ![alt text](3.png) 

## 8. AI development experience — Code0

Code0 was used as an AI development assistant to inspect the existing project structure, plan changes around existing patterns, implement focused updates, add tests, investigate UI issues, and revise project documentation. Changes were checked against role permissions and validated with the client build and automated tests.

Specific development tasks completed with Code0:

1. Added emergency priority to shift-swap requests, including request UI, manager queue ordering, and status display.
2. Traced missing swap-request controls and added an employee request form with shift/date/time and colleague selection.
3. Added department selection and safe Manager/Admin role requests during account registration, plus Admin approval/rejection actions.
4. Added client and server tests for swap requests, registration, and role-request approval.


