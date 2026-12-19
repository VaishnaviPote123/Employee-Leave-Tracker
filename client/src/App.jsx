import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CalendarDays, Users, Clock3, LayoutDashboard, CalendarCheck, BriefcaseBusiness, ArrowLeftRight, LogOut, Plus, Search, Pencil, Trash2, UserCheck, UserX, RefreshCw, ShieldCheck, Menu, X, CheckCircle2, AlertCircle } from 'lucide-react';
import api from './api';
import { getShiftTypeOptions, SHIFT_TYPES, shiftTypeKey, shiftTypeLabel } from './shiftTypes';

const today = () => new Date().toISOString().slice(0, 10);
const initialEmployee = { name: '', email: '', password: '', department: 'General', role: 'Employee', skills: '', weeklyHourLimit: 40, minRestHours: 11 };
const dateText = value => value ? new Date(value).toLocaleDateString() : '—';
const dateKey = value => new Date(value).toISOString().slice(0, 10);

export default function App() {
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('slt_user') || 'null'); } catch { return null; } });
  const [page, setPage] = useState('Dashboard');
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', department: '', requestedRole: 'Employee' });
  const [data, setData] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ type: '', message: '' });
  const [employeeModal, setEmployeeModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [employeeForm, setEmployeeForm] = useState(initialEmployee);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [leave, setLeave] = useState({ type: 'Annual', startDate: today(), endDate: today(), reason: '' });
  const [rota, setRota] = useState({ startDate: today(), endDate: today(), department: 'All' });
  const [mobileNav, setMobileNav] = useState(false);

  const isManager = user?.role === 'Manager';
  const canManageEmployees = ['Admin', 'Manager'].includes(user?.role);
  const navItems = useMemo(() => [
    { name: 'Dashboard', icon: LayoutDashboard }, { name: 'Leaves', icon: CalendarCheck },
    { name: 'Rota', icon: CalendarDays }, ...(canManageEmployees ? [{ name: 'Employees', icon: Users }] : []),
    ...(user?.role !== 'Employee' ? [{ name: 'Shifts', icon: Clock3 }] : []),
    { name: 'Swaps', icon: ArrowLeftRight }
  ], [canManageEmployees, user?.role]);

  const showNotice = (message, type = 'success') => { setNotice({ message, type }); window.setTimeout(() => setNotice({ message: '', type: '' }), 4200); };
  const run = async fn => { setBusy(true); setNotice({ type: '', message: '' }); try { await fn(); return true; } catch (error) { showNotice(error.response?.data?.message || error.message || 'Something went wrong.', 'error'); return false; } finally { setBusy(false); } };

  const loadPage = useCallback(async (target = page) => {
    if (!user) return;
    const paths = { Dashboard: '/dashboard', Leaves: '/leaves', Employees: '/employees', Rota: '/rota', Shifts: '/shifts', Swaps: '/swaps' };
    if (!paths[target]) return;
    return run(async () => {
      const response = await api.get(paths[target]);
      const rotaResponse = target === 'Swaps' && user.role === 'Employee' ? await api.get('/rota') : null;
      setData(previous => ({ ...previous, [target]: response.data, ...(rotaResponse ? { Rota: rotaResponse.data } : {}) }));
    });
  }, [user, page]);

  useEffect(() => { if (user) loadPage(page); }, [user, page, loadPage]);

  const signIn = async event => {
    event.preventDefault();
    await run(async () => {
      const response = await api.post('/auth/login', { email: authForm.email, password: authForm.password });
      localStorage.setItem('slt_token', response.data.token); localStorage.setItem('slt_user', JSON.stringify(response.data.user));
      setUser(response.data.user); setPage('Dashboard'); showNotice('Welcome back!');
    });
  };
  const register = async event => {
    event.preventDefault();
    await run(async () => { const response = await api.post('/auth/register', authForm); setAuthMode('login'); showNotice(response.data.message || 'Account created. Sign in to continue.'); });
  };
  const logout = () => { localStorage.removeItem('slt_token'); localStorage.removeItem('slt_user'); setUser(null); setData({}); setPage('Dashboard'); };
  const patch = async (url, body, target = page) => run(async () => { await api.patch(url, body); await loadPage(target); showNotice('Changes saved.'); });
  const requestSwap = async payload => {
    const submitted = await run(async () => { await api.post('/swaps', payload); });
    if (!submitted) return false;
    if (await loadPage('Swaps')) showNotice('Shift swap request submitted for manager approval.');
    return true;
  };

  const openAddEmployee = () => { setEditing(null); setEmployeeForm({ ...initialEmployee, department: user.role === 'Manager' ? user.department : 'General' }); setEmployeeModal(true); };
  const openEditEmployee = employee => { setEditing(employee); setEmployeeForm({ name: employee.name || '', email: employee.email || '', password: '', department: employee.department || 'General', role: employee.role || 'Employee', skills: (employee.skills || []).join(', '), weeklyHourLimit: employee.weeklyHourLimit || 40, minRestHours: employee.minRestHours || 11 }); setEmployeeModal(true); };
  const saveEmployee = async event => {
    event.preventDefault();
    await run(async () => {
      const payload = { name: employeeForm.name, department: employeeForm.department, role: employeeForm.role, skills: employeeForm.skills.split(',').map(x => x.trim()).filter(Boolean), weeklyHourLimit: Number(employeeForm.weeklyHourLimit), minRestHours: Number(employeeForm.minRestHours) };
      let successMessage = editing ? 'Employee updated.' : 'Employee added.';
      let syncWarning = false;
      if (!editing) {
        Object.assign(payload, { email: employeeForm.email, password: employeeForm.password });
        const response = await api.post('/employees', payload);
        syncWarning = Boolean(response.data.rotaSyncWarning);
        successMessage = response.data.rotaSyncWarning
          || (response.data.rotasUpdated ? `Employee added to ${response.data.rotasUpdated} existing rota(s).` : successMessage);
      }
      else await api.patch(`/employees/${editing._id}`, payload);
      setEmployeeModal(false); await loadPage('Employees'); showNotice(successMessage, syncWarning ? 'error' : 'success');
    });
  };
  const toggleActive = employee => patch(`/employees/${employee._id}/active`, { active: !employee.active }, 'Employees');
  const deleteEmployee = employee => { if (window.confirm(`Permanently delete ${employee.name}? Their leave records and rota assignments will also be removed. This cannot be undone.`)) run(async () => { await api.delete(`/employees/${employee._id}`); await loadPage('Employees'); showNotice('Employee permanently deleted.'); }); };

  if (!user) return <AuthScreen mode={authMode} setMode={setAuthMode} form={authForm} setForm={setAuthForm} submit={authMode === 'login' ? signIn : register} busy={busy} notice={notice} />;
  const currentRows = Array.isArray(data[page]) ? data[page] : [];
  const employees = currentRows.filter(employee => `${employee.name} ${employee.email} ${employee.department} ${employee.role}`.toLowerCase().includes(search.toLowerCase())).filter(employee => statusFilter === 'all' || (statusFilter === 'active' ? employee.active : !employee.active));

  return <div className="app-shell">
    {mobileNav && <button className="nav-scrim" aria-label="Close menu" onClick={() => setMobileNav(false)} />}
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-icon"><Activity size={21}/></div><div><strong>SmartLeave</strong><small>WORKFORCE SUITE</small></div><button className="mobile-close" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{navItems.map(item => <button key={item.name} className={`nav-item ${page === item.name ? 'selected' : ''}`} onClick={() => { setPage(item.name); setMobileNav(false); setSearch(''); }}><item.icon size={18}/><span>{item.name}</span>{page === item.name && <span className="nav-dot"/>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="profile"><div className="avatar">{user.name?.slice(0, 1).toUpperCase()}</div><div className="profile-info"><b>{user.name}</b><span>{user.role} · {user.department}</span></div></div><button className="logout" onClick={logout}><LogOut size={17}/> Sign out</button></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={() => setMobileNav(true)}><Menu/></button><div><span className="eyebrow">WORKFORCE MANAGEMENT</span><h1>{page}</h1></div><div className="topbar-right"><span className="today-label">{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span><div className="top-avatar">{user.name?.slice(0,1).toUpperCase()}</div></div></header>
      {notice.message && <div className={`toast ${notice.type}`}><span>{notice.type === 'error' ? <AlertCircle size={18}/> : <CheckCircle2 size={18}/>}</span>{notice.message}<button onClick={() => setNotice({ type: '', message: '' })}>×</button></div>}
      {page === 'Dashboard' && <Dashboard data={data.Dashboard || {}} user={user} go={setPage} />}
      {page === 'Employees' && <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">PEOPLE DIRECTORY</span><h2>Employee management</h2><p>{isManager ? `Manage team members in ${user.department}.` : 'Manage people, roles and department access across your organization.'}</p></div><button className="primary-btn" onClick={openAddEmployee}><Plus size={17}/> Add employee</button></div>
        <div className="toolbar"><div className="search-box"><Search size={17}/><input placeholder="Search name, email, department..." value={search} onChange={e => setSearch(e.target.value)}/></div><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All employees</option><option value="active">Active</option><option value="inactive">Inactive</option></select><button className="icon-btn" onClick={() => loadPage('Employees')} title="Refresh"><RefreshCw size={17}/></button></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>ROLE</th>{user.role === 'Admin' && <th>ROLE REQUEST</th>}<th>STATUS</th><th>WEEKLY HOURS</th><th className="right">ACTIONS</th></tr></thead><tbody>{employees.map(employee => <tr key={employee._id}><td><div className="person-cell"><div className="mini-avatar">{employee.name?.slice(0,1).toUpperCase()}</div><div><b>{employee.name}</b><span>{employee.email}</span></div></div></td><td>{employee.department}</td><td><span className={`role-pill ${employee.role.toLowerCase()}`}>{employee.role}</span></td>{user.role === 'Admin' && <td>{employee.requestedRole ? <span className="status-pill pending">{employee.requestedRole} requested</span> : '—'}</td>}<td><span className={`status-pill ${employee.active ? 'active' : 'inactive'}`}><i/>{employee.active ? 'Active' : 'Inactive'}</span></td><td>{employee.weeklyHourLimit || 40} hrs</td><td><div className="actions">{user.role === 'Admin' && employee.requestedRole && <><button className="small-btn approve" onClick={() => patch(`/employees/${employee._id}/role-request`, { status: 'Approved' }, 'Employees')}>Approve {employee.requestedRole}</button><button className="small-btn reject" onClick={() => patch(`/employees/${employee._id}/role-request`, { status: 'Rejected' }, 'Employees')}>Reject</button></>}<button className="icon-btn" title="Edit" onClick={() => openEditEmployee(employee)}><Pencil size={16}/></button><button className="icon-btn" title={employee.active ? 'Deactivate' : 'Reactivate'} onClick={() => toggleActive(employee)}>{employee.active ? <UserX size={16}/> : <UserCheck size={16}/>}</button><button className="icon-btn danger-icon" title="Permanently delete" onClick={() => deleteEmployee(employee)}><Trash2 size={16}/></button></div></td></tr>)}</tbody></table>{!employees.length && <div className="empty-state"><Users size={30}/><b>No employees found</b><span>Try changing your search or add a new employee.</span></div>}</div>
        <div className="table-footer">Showing {employees.length} employee{employees.length === 1 ? '' : 's'} <span>{user.role === 'Manager' ? 'Department access' : 'Organization-wide access'}</span></div>
      </section>}
      {page === 'Leaves' && <LeavesPage rows={currentRows} user={user} leave={leave} setLeave={setLeave} busy={busy} submit={async e => { e.preventDefault(); await run(async () => { await api.post('/leaves', leave); await loadPage('Leaves'); showNotice('Leave request submitted.'); }); }} patch={patch}/>}
      {page === 'Rota' && <RotaPage rows={currentRows} user={user} rota={rota} setRota={setRota} busy={busy} deleteRota={async row => { if (window.confirm(`Delete this ${row.status.toLowerCase()} rota? All its shift assignments will be removed. This cannot be undone.`)) await run(async () => { await api.delete(`/rota/${row._id}`); await loadPage('Rota'); showNotice('Rota deleted.'); }); }} generate={async e => { e.preventDefault(); await run(async () => { const response = await api.post('/rota/generate', { ...rota, department: isManager ? user.department : rota.department }); await loadPage('Rota'); showNotice(`Draft created with ${response.data.assignments?.length || 0} assignments.`); }); }} patch={patch} requestSwap={requestSwap}/>} 
      {page === 'Shifts' && <SimpleRows title="Shift templates" rows={currentRows} columns={['name','code','startTime','endTime','hours','department']}/>}
      {page === 'Swaps' && <SwapPage rows={currentRows} user={user} patch={patch} rotas={data.Rota || []} requestSwap={requestSwap} busy={busy}/>}
    </main>
    {employeeModal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setEmployeeModal(false); }}><form className="employee-modal" onSubmit={saveEmployee}><div className="modal-header"><div><span className="eyebrow">TEAM DIRECTORY</span><h2>{editing ? 'Edit employee' : 'Add employee'}</h2></div><button type="button" className="icon-btn" onClick={() => setEmployeeModal(false)}><X size={19}/></button></div><div className="form-grid"><label>Full name<input required value={employeeForm.name} onChange={e => setEmployeeForm({ ...employeeForm, name: e.target.value })}/></label><label>Email address<input type="email" required disabled={!!editing} value={employeeForm.email} onChange={e => setEmployeeForm({ ...employeeForm, email: e.target.value })}/></label>{!editing && <label className="span-two">Temporary password<input type="password" minLength="8" required value={employeeForm.password} onChange={e => setEmployeeForm({ ...employeeForm, password: e.target.value })}/><small>At least 8 characters. The employee can use this to sign in.</small></label>}<label>Department<input required disabled={isManager} value={isManager ? user.department : employeeForm.department} onChange={e => setEmployeeForm({ ...employeeForm, department: e.target.value })}/></label><label>Role<select value={employeeForm.role} onChange={e => setEmployeeForm({ ...employeeForm, role: e.target.value })}><option>Employee</option><option>Manager</option>{!isManager && <option>Admin</option>}</select></label><label>Weekly hour limit<input type="number" min="1" max="168" value={employeeForm.weeklyHourLimit} onChange={e => setEmployeeForm({ ...employeeForm, weeklyHourLimit: e.target.value })}/></label><label>Minimum rest (hours)<input type="number" min="0" max="48" value={employeeForm.minRestHours} onChange={e => setEmployeeForm({ ...employeeForm, minRestHours: e.target.value })}/></label><label className="span-two">Skills <small>Separate skills with commas</small><input placeholder="e.g. Customer support, Excel, First aid" value={employeeForm.skills} onChange={e => setEmployeeForm({ ...employeeForm, skills: e.target.value })}/></label></div><div className="modal-footer"><button type="button" className="secondary-btn" onClick={() => setEmployeeModal(false)}>Cancel</button><button className="primary-btn" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Create employee'}</button></div></form></div>}
  </div>;
}

function AuthScreen({ mode, setMode, form, setForm, submit, busy, notice }) {
  const [departments, setDepartments] = useState([]);
  const [departmentError, setDepartmentError] = useState('');

  useEffect(() => {
    if (mode !== 'register') return undefined;
    let active = true;
    api.get('/departments').then(response => {
      if (!Array.isArray(response.data)) throw new Error('Department list is unavailable.');
      if (active) {
        setDepartments(response.data);
        setForm(current => ({ ...current, department: current.department || response.data[0] || '' }));
        setDepartmentError('');
      }
    }).catch(error => {
      if (active) setDepartmentError(error.response?.data?.message || error.message || 'Unable to load departments.');
    });
    return () => { active = false; };
  }, [mode, setForm]);

  return <div className="auth-screen"><div className="auth-decoration decor-one"/><div className="auth-decoration decor-two"/><form className="auth-card" onSubmit={submit}>
    <div className="auth-brand"><div className="brand-icon"><Activity size={22}/></div><span>SmartLeave</span></div>
    <div className="eyebrow">YOUR WORKFORCE, IN SYNC</div>
    <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
    <p className="auth-sub">{mode === 'login' ? 'Sign in to manage your workday.' : 'Create an account and choose your department and requested role.'}</p>
    {notice.message && <div className={`inline-notice ${notice.type}`}>{notice.message}</div>}
    {mode === 'register' && <label>Full name<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Your name"/></label>}
    <label>Email address<input required type="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} placeholder="you@company.com"/></label>
    <label>Password<input required type="password" minLength="8" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} placeholder="At least 8 characters"/></label>
    {mode === 'register' && <>
      <label>Department<select required value={form.department} disabled={!departments.length || busy} onChange={event => setForm({ ...form, department: event.target.value })}><option value="">Select department</option>{departments.map(department => <option key={department} value={department}>{department}</option>)}</select></label>
      {departmentError && <div className="inline-notice error">{departmentError}</div>}
      <label>Role<select value={form.requestedRole} onChange={event => setForm({ ...form, requestedRole: event.target.value })}><option value="Employee">Employee</option><option value="Manager">Manager</option><option value="Admin">Admin</option></select><small>Manager and Admin access require approval by an existing Admin. Your account is created immediately with Employee access.</small></label>
    </>}
    <button className="primary-btn auth-submit" disabled={busy || (mode === 'register' && !departments.length)}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
    <p className="auth-switch">{mode === 'login' ? 'New to SmartLeave?' : 'Already have an account?'} <button type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create account' : 'Sign in'}</button></p>
    <div className="auth-foot"><ShieldCheck size={14}/> Secure role-based access</div>
  </form></div>;
}

function Dashboard({ data, user, go }) {
  const leaveBalance = data.leaveBalance || {
    year: new Date().getUTCFullYear(),
    allowance: 40,
    used: 0,
    remaining: 40
  };
  const cards = user.role === 'Employee'
    ? [
      { label: 'My pending requests', value: data.myPendingLeaves || 0, icon: Clock3, color: 'violet' },
      { label: 'Leaves remaining', value: leaveBalance.remaining, detail: `${leaveBalance.used} of ${leaveBalance.allowance} leaves used in ${leaveBalance.year}`, icon: CalendarCheck, color: 'green' },
      { label: 'Approved leaves', value: data.approvedLeaves || 0, icon: CalendarCheck, color: 'blue' },
      { label: 'Published rotas', value: data.publishedRotas || 0, icon: CalendarDays, color: 'blue' }
    ]
    : [
      { label: 'Active employees', value: data.employees || 0, icon: Users, color: 'violet' },
      { label: 'Pending requests', value: data.pendingLeaves || 0, icon: Clock3, color: 'amber' },
      { label: 'Approved leaves', value: data.approvedLeaves || 0, icon: CalendarCheck, color: 'green' },
      { label: 'Published rotas', value: data.publishedRotas || 0, icon: CalendarDays, color: 'blue' }
    ];
  return <div className="dashboard">
    <div className="welcome-banner"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>Good to see you, {user.name?.split(' ')[0]} <span>✦</span></h2><p>{user.role === 'Employee' ? 'Keep track of your yearly leave balance, requests, and upcoming shifts.' : 'Here is what is happening across your workforce today.'}</p></div><div className="banner-art"><div className="art-circle"><CalendarCheck size={42}/></div><span className="art-spark spark-a">✦</span><span className="art-spark spark-b">✧</span></div></div>
    <div className="stat-grid">{cards.map(card => <div className="stat-card" key={card.label}><div className={`stat-icon ${card.color}`}><card.icon size={20}/></div><span>{card.label}</span><strong>{card.value}</strong><small>{card.detail || 'Current overview'}</small></div>)}</div>
    <div className="dashboard-bottom">
      <section className="panel quick-panel"><div className="panel-heading"><div><span className="eyebrow">GET THINGS DONE</span><h2>Quick actions</h2></div></div><div className="quick-actions"><button onClick={() => go('Leaves')}><span className="quick-icon violet"><CalendarCheck size={19}/></span><span><b>{user.role === 'Employee' ? 'Apply for leave' : 'Review leave requests'}</b><small>Manage time off</small></span><span className="chevron">›</span></button>{user.role !== 'Employee' && <button onClick={() => go('Employees')}><span className="quick-icon blue"><Users size={19}/></span><span><b>Manage employees</b><small>People and permissions</small></span><span className="chevron">›</span></button>}<button onClick={() => go('Rota')}><span className="quick-icon green"><CalendarDays size={19}/></span><span><b>View rota</b><small>Check team schedules</small></span><span className="chevron">›</span></button></div></section>
      <section className="panel info-panel"><div className="panel-heading"><div><span className="eyebrow">ACCESS LEVEL</span><h2>Your role</h2></div><ShieldCheck size={21} className="muted-icon"/></div><div className="access-role">{user.role}</div><p>{user.role === 'Admin' ? 'Organization-wide access across all departments, including role administration.' : user.role === 'Manager' ? `Department-level access for ${user.department}. You can manage team members but cannot assign Admin privileges.` : 'Employee access to your leave requests and published work schedule.'}</p><div className="access-dept"><span>Department</span><b>{user.department || 'General'}</b></div>{user.role === 'Employee' && <div className="access-dept"><span>Employee status</span><b>{user.active === false ? 'Inactive' : 'Active'}</b></div>}</section>
    </div>
  </div>;
}

function LeavesPage({ rows, user, leave, setLeave, busy, submit, patch }) { return <div className="page-stack">{user.role === 'Employee' && <section className="panel"><div className="panel-heading"><div><span className="eyebrow">TIME OFF</span><h2>Request leave</h2><p>Submit your dates for manager review.</p></div></div><form className="leave-form" onSubmit={submit}><label>Leave type<select value={leave.type} onChange={e => setLeave({ ...leave, type: e.target.value })}>{['Annual','Sick','Casual','Unpaid','Other'].map(x => <option key={x}>{x}</option>)}</select></label><label>Start date<input type="date" required value={leave.startDate} onChange={e => setLeave({ ...leave, startDate: e.target.value })}/></label><label>End date<input type="date" min={leave.startDate} required value={leave.endDate} onChange={e => setLeave({ ...leave, endDate: e.target.value })}/></label><label className="reason-field">Reason<input value={leave.reason} onChange={e => setLeave({ ...leave, reason: e.target.value })} placeholder="Optional note"/></label><button className="primary-btn" disabled={busy}>Submit request</button></form></section>}<section className="panel"><div className="panel-heading"><div><span className="eyebrow">LEAVE MANAGEMENT</span><h2>{user.role === 'Employee' ? 'My requests' : 'Leave requests'}</h2></div></div><div className="table-scroll"><table className="data-table"><thead><tr>{user.role !== 'Employee' && <th>EMPLOYEE</th>}<th>TYPE</th><th>START</th><th>END</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{rows.map(row => <tr key={row._id}>{user.role !== 'Employee' && <td>{row.employee?.name || '—'}<small className="cell-sub">{row.employee?.department}</small></td>}<td>{row.type}</td><td>{dateText(row.startDate)}</td><td>{dateText(row.endDate)}</td><td><span className={`status-pill ${row.status?.toLowerCase()}`}>{row.status}</span></td><td>{user.role === 'Employee' && ['Pending','Approved'].includes(row.status) && <button className="small-btn" onClick={() => patch(`/leaves/${row._id}/cancel`, {})}>Cancel</button>}{user.role !== 'Employee' && row.status === 'Pending' && <div className="actions"><button className="small-btn approve" onClick={() => patch(`/leaves/${row._id}/review`, { status: 'Approved' })}>Approve</button><button className="small-btn reject" onClick={() => patch(`/leaves/${row._id}/review`, { status: 'Rejected' })}>Reject</button></div>}</td></tr>)}</tbody></table>{!rows.length && <div className="empty-state">No leave requests found.</div>}</div></section></div>; }

function RotaPage({ rows, user, rota, setRota, busy, generate, patch, requestSwap, deleteRota }) {
  const [swapTarget, setSwapTarget] = useState(null);
  const [swapShiftKey, setSwapShiftKey] = useState('');
  const [swapAssignmentId, setSwapAssignmentId] = useState('');
  const [swapNote, setSwapNote] = useState('');
  const [swapEmergency, setSwapEmergency] = useState(false);
  const availableSwapShifts = swapTarget
    ? getShiftTypeOptions(swapTarget.partners.map(partner => partner.assignment), swapTarget.assignment.shift)
    : [];
  const hasAvailableSwapShifts = availableSwapShifts.some(type => !type.disabled);
  const matchingSwapPartners = swapTarget?.partners.filter(partner => shiftTypeKey(partner.assignment.shift) === swapShiftKey) || [];
  const selectedSwapPartner = matchingSwapPartners.find(partner => String(partner.assignment._id) === swapAssignmentId);
  const makeDays = (startValue, endValue) => {
    const start = new Date(`${String(startValue).slice(0, 10)}T00:00:00Z`);
    const end = new Date(`${String(endValue).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];
    const days = [];
    for (let current = new Date(start); current <= end && days.length < 31; current.setUTCDate(current.getUTCDate() + 1)) days.push(new Date(current));
    return days;
  };
  const shiftStatus = assignment => {
    const date = dateKey(assignment.date);
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    if (date > todayKey) return 'Scheduled';
    if (date < todayKey) return 'Completed';
    const [sh, sm] = (assignment.shift?.startTime || '00:00').split(':').map(Number);
    const [eh, em] = (assignment.shift?.endTime || '23:59').split(':').map(Number);
    const start = new Date(now); start.setHours(sh || 0, sm || 0, 0, 0);
    const end = new Date(now); end.setHours(eh || 23, em || 59, 0, 0);
    if (end <= start) end.setDate(end.getDate() + 1);
    return now < start ? 'Scheduled' : now <= end ? 'In Progress' : 'Completed';
  };
  const submitSwap = async event => {
    event.preventDefault();
    if (!swapTarget || !selectedSwapPartner) return;
    const submitted = await requestSwap({
      assignment: swapTarget.assignment._id,
      requestedAssignment: selectedSwapPartner.assignment._id,
      requestedWith: selectedSwapPartner.employee._id,
      note: swapNote,
      emergency: swapEmergency
    });
    if (!submitted) return;
    setSwapTarget(null); setSwapShiftKey(''); setSwapAssignmentId(''); setSwapNote(''); setSwapEmergency(false);
  };

  return <div className="page-stack">
    {user.role !== 'Employee' && <section className="panel"><div className="panel-heading"><div><span className="eyebrow">SCHEDULING</span><h2>Generate a rota</h2><p>Create a draft based on leave, skills, hours and rest constraints.</p></div></div><form className="leave-form" onSubmit={generate}><label>Start date<input type="date" required value={rota.startDate} onChange={e => setRota({ ...rota, startDate: e.target.value })}/></label><label>End date<input type="date" min={rota.startDate} required value={rota.endDate} onChange={e => setRota({ ...rota, endDate: e.target.value })}/></label>{user.role === 'Admin' && <label>Department<input value={rota.department} onChange={e => setRota({ ...rota, department: e.target.value })}/></label>}<button className="primary-btn" disabled={busy}>Generate draft</button></form></section>}
    <section className="panel"><div className="panel-heading"><div><span className="eyebrow">TEAM SCHEDULE</span><h2>{user.role === 'Employee' ? 'My published schedule' : 'All employees · shift status & leave'}</h2><p>{user.role === 'Employee' ? 'Use Request swap on one of your published shifts. Your colleague must also have a shift on that date.' : 'Each employee is listed with daily shift, live shift status, leave or off-day information.'}</p></div></div>
      {rows.map(row => {
        const days = makeDays(row.startDate, row.endDate), assignments = row.assignments || [], employees = row.employees || [], leaves = row.leaves || [];
        return <div className="rota-card" key={row._id}>
          <div className="rota-top"><div><b>{dateText(row.startDate)} – {dateText(row.endDate)}</b><span>{row.department} · Revision {row.revision}</span></div><span className={`status-pill ${row.status.toLowerCase()}`}>{row.status}</span></div>
          <div className="rota-metrics"><span><b>{employees.length}</b> employees</span><span><b>{assignments.length}</b> shift assignments</span><span><b>{row.shortages?.length || 0}</b> shortages</span></div>
          {user.role !== 'Employee' && <div className="actions">{row.status === 'Draft' && <button className="small-btn approve rota-publish" onClick={() => patch(`/rota/${row._id}/publish`, {})}>Publish rota</button>}{(user.role === 'Admin' || row.status !== 'Published') && <button className="small-btn reject" onClick={() => deleteRota(row)}><Trash2 size={14}/> Delete rota</button>}</div>}
          <div className="table-scroll rota-grid-scroll"><table className="data-table rota-grid"><thead><tr><th className="employee-sticky">EMPLOYEE / DEPARTMENT</th>{days.map(day => <th key={dateKey(day)}><span>{day.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' })}</span><small>{day.toLocaleDateString(undefined, { day: '2-digit', month: 'short', timeZone: 'UTC' })}</small></th>)}</tr></thead>
            <tbody>{employees.map(employee => <tr key={employee._id}><td className="employee-sticky"><b>{employee.name}</b><small className="cell-sub">{employee.department}</small></td>{days.map(day => {
              const dayKey = dateKey(day);
              const assignment = assignments.find(item => String(item.employee?._id || item.employee) === String(employee._id) && dateKey(item.date) === dayKey);
              const leave = leaves.find(item => String(item.employee?._id || item.employee) === String(employee._id) && dateKey(item.startDate) <= dayKey && dateKey(item.endDate) >= dayKey);
              const possiblePartners = assignments
                .filter(item => String(item.employee?._id || item.employee) !== String(employee._id) && dateKey(item.date) === dayKey)
                .map(item => ({ assignment: item, employee: employees.find(person => String(person._id) === String(item.employee?._id || item.employee)) }))
                .filter(partner => partner.employee);
              const status = assignment ? shiftStatus(assignment) : leave ? (leave.status === 'Approved' ? 'On Leave' : 'Leave Pending') : 'Off Duty';
              return <td key={`${employee._id}-${dateKey}`} className="rota-day-cell">
                {assignment ? <div className="rota-cell-content"><span className="rota-shift-chip"><b>{assignment.shift?.name || 'Shift'}</b><small>{assignment.shift?.startTime || ''}{assignment.shift?.endTime ? `–${assignment.shift.endTime}` : ''}</small></span><span className={`shift-status ${status.toLowerCase().replaceAll(' ','-')}`}>{status}</span>{user.role === 'Employee' && String(assignment.employee?._id || assignment.employee) === String(user._id) && row.status === 'Published' && <button className="small-btn swap-trigger" onClick={() => { setSwapTarget({ assignment, partners: possiblePartners }); setSwapShiftKey(''); setSwapAssignmentId(''); setSwapNote(''); setSwapEmergency(false); }}>Request swap</button>}</div>
                : leave ? <span className={`rota-leave-chip ${leave.status.toLowerCase()}`}>{leave.status === 'Approved' ? 'On leave' : 'Pending leave'}<small>{leave.type}</small></span> : <span className="rota-off-chip">Off Duty</span>}
              </td>;
            })}</tr>)}</tbody></table>{!employees.length && <div className="empty-state">No active employees found for this rota.</div>}</div>
          {row.shortages?.length > 0 && <p className="shortage-note">{row.shortages.length} staffing shortage(s) need attention.</p>}
        </div>;
      })}
      {!rows.length && <div className="empty-state">No rota schedules available yet. Generate a rota to see employees, shifts and leave together.</div>}
    </section>
    {swapTarget && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setSwapTarget(null); }}><form className="employee-modal" onSubmit={submitSwap}><div className="modal-header"><div><span className="eyebrow">SHIFT EXCHANGE</span><h2>Request a shift swap</h2></div><button type="button" className="icon-btn" onClick={() => setSwapTarget(null)}>×</button></div><p className="auth-sub">Choose a different shift type first, then select a colleague assigned to that shift on {dateText(swapTarget.assignment.date)}. A manager must approve the exchange.</p><div className="form-grid"><label className="span-two">Shift to swap to<select required value={swapShiftKey} onChange={e => { setSwapShiftKey(e.target.value); setSwapAssignmentId(''); }}><option value="">Select a shift type</option>{availableSwapShifts.map(type => <option key={type.key} value={type.key} disabled={type.disabled}>{type.label}{type.key === shiftTypeKey(swapTarget.assignment.shift) ? ' · Current shift' : type.disabled ? ' · No colleague scheduled' : ''}</option>)}</select></label><label className="span-two">Colleague on that shift<select required disabled={!swapShiftKey || !hasAvailableSwapShifts} value={swapAssignmentId} onChange={e => setSwapAssignmentId(e.target.value)}><option value="">Select a colleague</option>{matchingSwapPartners.map(partner => <option key={partner.assignment._id} value={partner.assignment._id}>{partner.employee.name} · {partner.employee.department}</option>)}</select></label>{!hasAvailableSwapShifts && <p className="swap-unavailable">{swapTarget.partners.length ? 'No colleagues are working a different shift type on this date.' : 'No colleagues with a shift on this date are available to exchange.'}</p>}<label className="span-two">Note (optional)<input value={swapNote} onChange={e => setSwapNote(e.target.value)} placeholder="Reason for swap"/></label><label className="span-two emergency-toggle"><input type="checkbox" checked={swapEmergency} onChange={e => setSwapEmergency(e.target.checked)}/><span>Mark as an emergency request for manager attention</span></label></div><div className="modal-footer"><button type="button" className="secondary-btn" onClick={() => setSwapTarget(null)}>Cancel</button><button className="primary-btn" disabled={!selectedSwapPartner}>{swapEmergency ? 'Submit emergency request' : 'Submit request'}</button></div></form></div>}
  </div>;
}
function SwapPage({ rows, user, patch, rotas, requestSwap, busy }) {
  const [assignmentId, setAssignmentId] = useState('');
  const [targetShiftKey, setTargetShiftKey] = useState('');
  const [targetAssignmentId, setTargetAssignmentId] = useState('');
  const [note, setNote] = useState('');
  const [emergency, setEmergency] = useState(false);
  const shiftOptions = (Array.isArray(rotas) ? rotas : []).flatMap(rota => {
    const assignments = rota.assignments || [];
    const people = new Map((rota.employees || []).map(person => [String(person._id), person]));
    return assignments
      .filter(assignment => String(assignment.employee?._id || assignment.employee) === String(user._id))
      .map(assignment => ({
        assignment,
        partners: assignments
          .filter(candidate => String(candidate.employee?._id || candidate.employee) !== String(user._id) && dateKey(candidate.date) === dateKey(assignment.date))
          .map(candidate => ({ assignment: candidate, employee: people.get(String(candidate.employee?._id || candidate.employee)) }))
          .filter(partner => partner.employee)
      }));
  });
  const selectedShift = shiftOptions.find(option => String(option.assignment._id) === assignmentId);
  const availableTargetShifts = selectedShift
    ? getShiftTypeOptions(selectedShift.partners.map(partner => partner.assignment), selectedShift.assignment.shift)
    : [];
  const hasAvailableTargetShifts = availableTargetShifts.some(type => !type.disabled);
  const matchingPartners = selectedShift?.partners.filter(partner => shiftTypeKey(partner.assignment.shift) === targetShiftKey) || [];
  const selectedPartner = matchingPartners.find(partner => String(partner.assignment._id) === targetAssignmentId);

  const submitRequest = async event => {
    event.preventDefault();
    if (!selectedShift || !selectedPartner) return;
    const submitted = await requestSwap({
      assignment: selectedShift.assignment._id,
      requestedAssignment: selectedPartner.assignment._id,
      requestedWith: selectedPartner.employee._id,
      note,
      emergency
    });
    if (!submitted) return;
    setAssignmentId('');
    setTargetShiftKey('');
    setTargetAssignmentId('');
    setNote('');
    setEmergency(false);
  };

  return <div className="page-stack">
    {user.role === 'Employee' && <section className="panel">
      <div className="panel-heading"><div><span className="eyebrow">SHIFT EXCHANGE</span><h2>Request a shift swap</h2><p>Select one of your published shifts, choose a different shift type, then select a colleague on that shift. A manager must approve the request.</p></div></div>
      <form className="swap-request-form" onSubmit={submitRequest}>
        {shiftOptions.length ? <div className="form-grid">
          <label>My shift<select required value={assignmentId} onChange={event => { setAssignmentId(event.target.value); setTargetShiftKey(''); setTargetAssignmentId(''); }}><option value="">Select a shift</option>{SHIFT_TYPES.map(type => {
            const typeAssignments = shiftOptions.filter(option => shiftTypeKey(option.assignment.shift) === type.key);
            return <optgroup key={type.key} label={type.label}>{typeAssignments.length ? typeAssignments.map(({ assignment }) => <option key={assignment._id} value={assignment._id}>{shiftTypeLabel(assignment.shift)} · {dateKey(assignment.date)} · {assignment.shift?.startTime || '--:--'}–{assignment.shift?.endTime || '--:--'}</option>) : <option disabled value={`unavailable-${type.key}`}>No published assignment</option>}</optgroup>;
          })}{shiftOptions.filter(option => !shiftTypeKey(option.assignment.shift)).length > 0 && <optgroup label="Other shifts">{shiftOptions.filter(option => !shiftTypeKey(option.assignment.shift)).map(({ assignment }) => <option key={assignment._id} value={assignment._id}>{assignment.shift?.name || 'Shift'} · {dateKey(assignment.date)} · {assignment.shift?.startTime || '--:--'}–{assignment.shift?.endTime || '--:--'}</option>)}</optgroup>}</select></label>
          <label>Shift to swap to<select required disabled={!hasAvailableTargetShifts} value={targetShiftKey} onChange={event => { setTargetShiftKey(event.target.value); setTargetAssignmentId(''); }}><option value="">Select a shift type</option>{availableTargetShifts.map(type => <option key={type.key} value={type.key} disabled={type.disabled}>{type.label}{type.key === shiftTypeKey(selectedShift?.assignment.shift) ? ' · Current shift' : type.disabled ? ' · No colleague scheduled' : ''}</option>)}</select></label>
          <label className="span-two">Colleague on that shift<select required disabled={!targetShiftKey} value={targetAssignmentId} onChange={event => setTargetAssignmentId(event.target.value)}><option value="">Select a colleague</option>{matchingPartners.map(partner => <option key={partner.assignment._id} value={partner.assignment._id}>{partner.employee.name} · {partner.employee.department}</option>)}</select></label>
          <label className="span-two">Note (optional)<input value={note} onChange={event => setNote(event.target.value)} placeholder="Reason for swap"/></label>
          <label className="span-two emergency-toggle"><input type="checkbox" checked={emergency} onChange={event => setEmergency(event.target.checked)}/><span>Mark as an emergency request for manager attention</span></label>
        </div> : <p className="swap-unavailable">No published shifts are available for swap requests.</p>}
        {selectedShift && !hasAvailableTargetShifts && <p className="swap-unavailable">{selectedShift.partners.length ? 'No colleagues are working a different shift type on this date.' : 'No colleagues with a shift on this date are available to exchange.'}</p>}
        <div className="modal-footer"><button className="primary-btn" disabled={busy || !selectedShift || !selectedPartner}>{busy ? 'Submitting...' : emergency ? 'Submit emergency request' : 'Submit request'}</button></div>
      </form>
    </section>}
    <section className="panel">
      <div className="panel-heading"><div><span className="eyebrow">SHIFT EXCHANGE</span><h2>Shift swap requests</h2><p>Emergency requests are prioritized for review. All requests still require manager approval.</p></div></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>REQUESTED BY</th><th>SWAP WITH</th><th>SHIFT EXCHANGE / DATE & TIME</th><th>NOTE</th><th>PRIORITY</th><th>STATUS</th>{user.role !== 'Employee' && <th>ACTIONS</th>}</tr></thead><tbody>{rows.map(row => <tr key={row._id}><td>{row.requester?.name || '—'}</td><td>{row.requestedWith?.name || '—'}</td><td>{row.shiftDetails?.shift?.name || 'Shift'}{row.requestedShiftDetails?.shift?.name ? ` → ${row.requestedShiftDetails.shift.name}` : ''}<small className="cell-sub">{row.shiftDetails?.date ? dateKey(row.shiftDetails.date) : '—'}{row.shiftDetails?.shift?.startTime ? ` · ${row.shiftDetails.shift.startTime}–${row.shiftDetails.shift.endTime || ''}` : ''}{row.requestedShiftDetails?.shift?.startTime ? ` → ${row.requestedShiftDetails.shift.startTime}–${row.requestedShiftDetails.shift.endTime || ''}` : ''}</small></td><td>{row.note || '—'}</td><td>{row.emergency ? <span className="emergency-badge">Emergency</span> : '—'}</td><td><span className={`status-pill ${row.status.toLowerCase()}`}>{row.status}</span></td>{user.role !== 'Employee' && <td>{row.status === 'Pending' ? <div className="actions"><button className="small-btn approve" onClick={() => patch(`/swaps/${row._id}/review`, { status: 'Approved' })}>Approve & exchange</button><button className="small-btn reject" onClick={() => patch(`/swaps/${row._id}/review`, { status: 'Rejected' })}>Reject</button></div> : row.reviewedBy?.name || 'Reviewed'}</td>}</tr>)}</tbody></table>{!rows.length && <div className="empty-state">{user.role === 'Employee' ? 'No shift swap requests yet. Submit one using the form above.' : 'No shift swap requests yet.'}</div>}</div>
    </section>
  </div>;
}
function SimpleRows({ title, rows, columns, user, patch }) { const value = (row, key) => { const raw = row[key]; if (key === 'requester' || key === 'requestedWith') return raw?.name || '—'; if (key === 'status') return <span className={`status-pill ${String(raw).toLowerCase()}`}>{raw}</span>; return String(raw ?? '—'); }; return <section className="panel"><div className="panel-heading"><div><span className="eyebrow">WORKFORCE</span><h2>{title}</h2></div></div><div className="table-scroll"><table className="data-table"><thead><tr>{columns.map(c => <th key={c}>{c.replace(/[A-Z]/g, m => ` ${m}`).toUpperCase()}</th>)}{user?.role !== 'Employee' && columns.includes('status') && <th>ACTIONS</th>}</tr></thead><tbody>{rows.map(row => <tr key={row._id}>{columns.map(c => <td key={c}>{value(row,c)}</td>)}{user?.role !== 'Employee' && columns.includes('status') && <td>{row.status === 'Pending' && <div className="actions"><button className="small-btn approve" onClick={() => patch(`/swaps/${row._id}/review`, { status: 'Approved' })}>Approve</button><button className="small-btn reject" onClick={() => patch(`/swaps/${row._id}/review`, { status: 'Rejected' })}>Reject</button></div>}</td>}</tr>)}</tbody></table>{!rows.length && <div className="empty-state">No records found.</div>}</div></section>; }
