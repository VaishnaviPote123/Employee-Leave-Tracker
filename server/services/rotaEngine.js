const { User, Leave, Shift, Rota } = require('../models');
const DAY = 86400000;
const day = value => { const d = new Date(value); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); };
const plusDays = (date, n) => new Date(date.getTime() + n * DAY);
const key = date => date.toISOString().slice(0, 10);
const shiftKind = shift => {
  const value = `${shift.name || ''} ${shift.code || ''}`.toLowerCase();
  if (value.includes('morning') || /\bmor\b/.test(value)) return 'morning';
  if (value.includes('afternoon') || /\baft\b/.test(value)) return 'afternoon';
  if (value.includes('night') || /\bngt\b/.test(value)) return 'night';
  return null;
};
exports.generate = async ({ startDate, endDate, department = 'All', actor, previewEmployeeId }) => {
  const start = day(startDate), end = day(endDate);
  if (!startDate || !endDate || Number.isNaN(+start) || Number.isNaN(+end) || end < start || (end - start) / DAY > 30) {
    throw new Error('Choose a valid date range of up to 31 days.');
  }
  const shiftFilter = { active: true };
  if (department !== 'All') shiftFilter.department = department;
  const shifts = await Shift.find(shiftFilter);
  const templates = { morning: null, afternoon: null, night: null };
  for (const shift of shifts) { const kind = shiftKind(shift); if (kind && !templates[kind]) templates[kind] = shift; }
  const missing = Object.keys(templates).filter(kind => !templates[kind]);
  if (missing.length) throw new Error(`Missing active shift template(s): ${missing.join(', ')}. Create Morning (MOR), Afternoon (AFT), and Night (NGT) templates for ${department}.`);

  const employeeFilter = { active: true, role: 'Employee' };
  if (department !== 'All') employeeFilter.department = department;
  const employees = await User.find(employeeFilter).sort({ name: 1 });
  const leaves = await Leave.find({ status: 'Approved', startDate: { $lte: plusDays(end, 1) }, endDate: { $gte: start } });
  const assignments = [], shortages = [];
  const totalDays = Math.floor((end - start) / DAY) + 1;
  const weekStartFor = date => { const mondayOffset = (date.getUTCDay() + 6) % 7; return plusDays(date, -mondayOffset); };
  const weekCache = new Map();
  const getWeekEmployees = date => {
    const monday = weekStartFor(date), weekKey = key(monday);
    if (weekCache.has(weekKey)) return weekCache.get(weekKey);
    const sunday = plusDays(monday, 6);
    const eligible = employees.filter(employee => {
      const leaveDays = new Set();
      for (const leave of leaves) {
        if (String(leave.employee) !== String(employee._id)) continue;
        const from = day(leave.startDate) > monday ? day(leave.startDate) : monday;
        const to = day(leave.endDate) < sunday ? day(leave.endDate) : sunday;
        for (let d = from; d <= to; d = plusDays(d, 1)) leaveDays.add(key(d));
      }
      return leaveDays.size < 2;
    });
    // Rotate the two special assignments each calendar week in a deterministic order.
    const weekNumber = Math.floor(monday.getTime() / (7 * DAY));
    const afternoonIndex = eligible.length ? weekNumber % eligible.length : 0;
    const nightIndex = eligible.length > 1 ? (afternoonIndex + 1) % eligible.length : -1;
    const allocation = eligible.map((employee, index) => ({
      employee,
      shift: index === afternoonIndex ? templates.afternoon : index === nightIndex ? templates.night : templates.morning
    }));
    const result = { allocation, eligible };
    weekCache.set(weekKey, result);
    return result;
  };

  for (let i = 0; i < totalDays; i++) {
    const date = plusDays(start, i);
    const dow = date.getUTCDay();
    if (dow === 0 || dow === 6) continue; // Saturday and Sunday remain off duty.
    const { allocation } = getWeekEmployees(date);
    for (const item of allocation) {
      const employeeId = String(item.employee._id);
      if (previewEmployeeId && employeeId !== String(previewEmployeeId)) continue;
      const onLeave = leaves.some(leave => String(leave.employee) === employeeId && day(leave.startDate) <= date && day(leave.endDate) >= date);
      if (onLeave) continue;
      assignments.push({ employee: item.employee._id, shift: item.shift._id, date, department: item.employee.department });
    }
  }

  if (previewEmployeeId) return assignments;

  const previous = await Rota.findOne({ startDate: start, endDate: end, department, status: 'Draft' }).sort({ revision: -1 });
  const revision = previous ? previous.revision + 1 : 1;
  if (previous) await Rota.updateMany({ startDate: start, endDate: end, department, status: 'Draft' }, { $set: { status: 'Superseded' } });
  return Rota.create({ startDate: start, endDate: end, department, status: 'Draft', assignments, shortages, generatedBy: actor, revision });
};

exports.previewEmployeeAssignments = ({ startDate, endDate, department = 'All', employeeId }) =>
  exports.generate({ startDate, endDate, department, previewEmployeeId: employeeId });
