# Smart Leave Tracker — MERN Workforce Suite

A MERN application for employee directory management, leave requests, shift planning and rota generation. Includes a responsive dashboard and server-enforced role permissions.

## Features

- JWT authentication and bcrypt password hashing.
- Three roles: Admin, Manager and Employee.
- Employee directory with create, edit, deactivate, reactivate and permanent delete actions.
- Manager permissions are restricted to their own department. Managers can assign Employee or Manager roles, but cannot assign Admin.
- Admins can manage all departments and assign any role.
- Public sign-up offers a fixed department list and Employee/Manager/Admin choices. Accounts are created immediately with Employee access; Manager/Admin requests require Admin approval.
- Leave submission, cancellation, approval and rejection.
- Shift templates, staffing requirements and rota generation.
- Rota generation considers approved leave, required skills, weekly hour limits, overlapping shifts and minimum rest time.
- Draft and published rota workflow, swap requests, dashboard summaries and CSV leave export.
- Audit events for employee and leave operations.
- Responsive UI for desktop, tablet and mobile.

## Technology

- Frontend: React 18, Vite, Axios, Lucide React.
- Backend: Node.js, Express, MongoDB, Mongoose, JWT, bcryptjs.

## Requirements

- Node.js 18 or later (Node 20+ recommended).
- MongoDB running locally or a MongoDB connection URI.

## Setup on Windows PowerShell

### 1. Backend

```powershell
cd server
Copy-Item .env.example .env
```

Edit `server/.env` and set `MONGO_URI`, `JWT_SECRET`, and `CLIENT_URL`. Generate a strong JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Paste the output as `JWT_SECRET`. Start MongoDB, then run:

```powershell
npm install
npm run dev
```

API: `http://localhost:5000/api`  
Health check: `http://localhost:5000/api/health`

### 2. Frontend (open a second terminal)

```powershell
cd client
Copy-Item .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

## Registration and role requests

Registration offers these departments:

- Information Technology
- Human Resources
- Finance & Accounting
- Sales & Marketing
- Operations
- Administration
- Customer Support
- Research & Development
- Legal & Compliance
- IT Security
- Engineering
- Quality Assurance

Account creation is immediate. Every public registration starts with Employee access. Selecting Manager or Admin records a role request; it does not grant those privileges. An existing Admin can approve or reject requests from Employee management. Approval changes the user's role; rejection leaves the account as an Employee.

To bootstrap the first Admin, register normally, then use MongoDB Compass to edit that user's `role` field to `Admin` in the `users` collection. After this one-time bootstrap, the Admin can manage role requests and promote employees through the application.

Do not expose the bootstrap Admin credentials or MongoDB connection string. Never commit `.env` files.

## Run tests

From `server`:

```powershell
npm test
```

From `client`:

```powershell
npm test
npm run build
```

## Employee permission matrix

| Action | Manager | Admin |
|---|---|---|
| View employees | Own department | All departments |
| Add employee | Own department | Any department |
| Edit employee | Own department | Any department |
| Deactivate / reactivate | Own department | Any department |
| Permanently delete | Own department | Any department |
| Change Employee / Manager role | Own department | Any department |
| Assign Admin role | No | Yes |
| Manage other departments | No | Yes |

Permissions are checked by the backend API, not only hidden in the UI. Managers cannot change their own department through employee management, manage Admin accounts, or delete their own account.

## Notes

- Permanent employee deletion removes that employee's leave and balance records, swap requests and rota assignments. Audit history is retained.
- The rota generator is a deterministic heuristic, not a proof of globally optimal staffing. Review shortages before publishing.
- This is an educational/demo MVP, not a production-certified HR/payroll platform. Add organization-specific policies, stronger operational monitoring, backups and security review before real workplace use.

## Rota employee visibility update

The rota view now shows an employee-by-day calendar for each rota. Active employees in the visible scope are listed even when they have no shift assignment. Each day displays the assigned shift and time, approved leave, pending leave, or Off / Unassigned. Admins see the employees for the rota's department (or all departments for an All-department rota), Managers see their department, and Employees see only their own published schedule.


### Shift status and shift swaps
- The rota calendar lists active employees in the rota's department and shows each day as a scheduled, in-progress, completed, leave, or off-duty status.
- Employees can request a shift exchange from the Swaps page or their published rota by selecting one of their shifts and a colleague assigned on the same date. Requests are visible to the requester, the colleague, and the department manager.
- Employees can mark a request as an emergency so it is prioritized in the swap review list. Emergency requests still require manager approval and are subject to the same leave-conflict checks.
- Managers can approve or reject requests. Approval exchanges the two employees' assignments on the published rota; it does not simply change the request label.
- Shift status is calculated from the shift date and configured start/end times on the client. It is a display status, not a separate manually editable database field.

## Create the default shift templates

After configuring `server/.env` with a working `MONGO_URI`, run this from the `server` folder:

```powershell
npm run seed:shifts
```

This safely creates or updates three active shift templates for the Information Technology department:

- Morning Shift (`MOR`): 09:00–17:00, 8 hours
- Afternoon Shift (`AFT`): 13:00–21:00, 8 hours
- Night Shift (`NGT`): 21:00–05:00, 8 hours (crosses midnight)

To seed another department, set `$env:SHIFT_DEPARTMENT` before running the command, for example:

```powershell
$env:SHIFT_DEPARTMENT = 'Human Resources'
npm run seed:shifts
Remove-Item Env:SHIFT_DEPARTMENT
```

The command connects to the MongoDB database configured by `MONGO_URI`; it does not create employee assignments or publish a rota. Generate a new rota after confirming the templates appear in Schedule Configuration.


## Create the three shift templates
From the `slt_updated/server` folder, make sure `.env` contains the correct `MONGO_URI` for the same database used by the running app, then run:

```powershell
npm install
npm run seed:shifts
```

The seed command upserts Morning (MOR), Afternoon (AFT), and Night (NGT) for `SHIFT_DEPARTMENT` (defaults to `Information Technology`). Refresh the Shifts page after it completes. If the templates still do not appear, verify that `MONGO_URI` in this server `.env` points to the exact database used by the app.

## Delete rotas
Admins can delete Draft and Published rotas. Managers can delete Draft rotas only in their own department. Deleting a rota also removes shift-swap requests linked to its assignments. This action cannot be undone.
