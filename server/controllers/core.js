const { User, Leave, Balance, Shift, Requirement, Rota, Swap } = require('../models');
const audit = require('../utils/audit');
const { regenerateAffected } = require('../services/automation');
const departments = require('../config/departments');
const id = value => String(value?._id || value);

exports.me = async (req, res) => res.json(req.user);
exports.departments = async (req, res) => res.json(departments);
exports.applyLeave = async (req, res) => {
  const { type, startDate, endDate, reason } = req.body;
  const start = new Date(startDate), end = new Date(endDate);
  if (!startDate || !endDate || Number.isNaN(+start) || Number.isNaN(+end) || end < start) return res.status(400).json({ message: 'Valid leave dates are required.' });
  const leave = await Leave.create({ employee: req.user._id, type, startDate: start, endDate: end, reason });
  await audit(req.user._id, 'Leave submitted', 'Leave', leave._id);
  res.status(201).json(leave);
};
exports.listLeaves = async (req, res) => {
  let filter = {};
  if (req.user.role === 'Employee') filter.employee = req.user._id;
  const items = await Leave.find(filter).populate('employee', 'name email department').populate('reviewedBy', 'name').sort('-createdAt');
  res.json(req.user.role === 'Manager' ? items.filter(l => l.employee?.department === req.user.department) : items);
};
exports.reviewLeave = async (req, res) => {
  const leave = await Leave.findById(req.params.id).populate('employee');
  if (!leave) return res.status(404).json({ message: 'Leave not found.' });
  if (req.user.role === 'Manager' && leave.employee.department !== req.user.department) return res.status(403).json({ message: 'Outside your department.' });
  if (!['Approved', 'Rejected'].includes(req.body.status)) return res.status(400).json({ message: 'Status must be Approved or Rejected.' });
  if (leave.status !== 'Pending') return res.status(400).json({ message: 'Only pending leave can be reviewed.' });
  leave.status = req.body.status; leave.reviewedBy = req.user._id; leave.reviewNote = req.body.note || '';
  await leave.save(); await audit(req.user._id, `Leave ${leave.status}`, 'Leave', leave._id);
  if (leave.status === 'Approved') await regenerateAffected(leave, req.user._id);
  res.json(leave);
};
exports.cancelLeave = async (req, res) => {
  const leave = await Leave.findById(req.params.id);
  if (!leave || id(leave.employee) !== id(req.user._id)) return res.status(404).json({ message: 'Leave not found.' });
  if (!['Pending', 'Approved'].includes(leave.status)) return res.status(400).json({ message: 'Cannot cancel this leave.' });
  leave.status = 'Cancelled'; await leave.save(); await regenerateAffected(leave, req.user._id); res.json(leave);
};
exports.shifts = async (req, res) => {
  const filter = req.user.role === 'Employee' ? { active: true } : {};
  if (req.user.role === 'Manager') filter.department = req.user.department;
  res.json(await Shift.find(filter).sort('name'));
};
exports.createShift = async (req, res) => {
  const { name, code, startTime, endTime, hours, department, requiredSkills = [] } = req.body;
  if (!name || !code || !startTime || !endTime || !Number.isFinite(Number(hours)) || Number(hours) <= 0) {
    return res.status(400).json({ message: 'Name, code, start time, end time and valid hours are required.' });
  }
  const chosenDepartment = req.user.role === 'Manager' ? req.user.department : (department || 'General');
  const shift = await Shift.create({ name: name.trim(), code: code.trim().toUpperCase(), startTime, endTime, hours: Number(hours), department: chosenDepartment, requiredSkills, active: true });
  await audit(req.user._id, 'Shift template created', 'Shift', shift._id);
  res.status(201).json(shift);
};
exports.requirements = async (req, res) => res.json(await Requirement.find().populate('shift').sort('dayOfWeek'));
exports.saveRequirement = async (req, res) => {
  const row = await Requirement.findOneAndUpdate({ department: req.body.department, shift: req.body.shift, dayOfWeek: req.body.dayOfWeek }, req.body, { upsert: true, new: true, runValidators: true });
  res.json(row);
};
exports.generateRota = async (req, res) => {
  try {
    const department = req.user.role === 'Manager' ? req.user.department : (req.body.department || 'All');
    const rota = await require('../services/rotaEngine').generate({ ...req.body, department, actor: req.user._id });
    await audit(req.user._id, 'Rota generated', 'Rota', rota._id); res.status(201).json(rota);
  } catch (error) { res.status(400).json({ message: error.message }); }
};
exports.listRota = async (req, res) => {
  const filter = req.user.role === 'Employee'
    ? { status: 'Published', $or: [{ department: req.user.department }, { department: 'All' }] }
    : req.user.role === 'Manager'
      ? { department: req.user.department }
      : {};

  const rotas = await Rota.find(filter)
    .populate('assignments.employee', 'name email department role active')
    .populate('assignments.shift')
    .sort('-startDate');

  const result = await Promise.all(rotas.map(async rota => {
    const employeeFilter = { active: true, role: 'Employee' };
    if (req.user.role === 'Employee' || req.user.role === 'Manager') employeeFilter.department = req.user.department;
    else if (rota.department && rota.department !== 'All') employeeFilter.department = rota.department;

    const employees = await User.find(employeeFilter)
      .select('name email department role active')
      .sort({ department: 1, name: 1 });

    const leaveFilter = {
      employee: { $in: employees.map(employee => employee._id) },
      status: { $in: ['Approved', 'Pending'] },
      startDate: { $lte: rota.endDate },
      endDate: { $gte: rota.startDate }
    };
    const leaves = await Leave.find(leaveFilter)
      .select('employee type startDate endDate status reason')
      .populate('employee', 'name department')
      .sort({ startDate: 1 });

    return { ...rota.toObject(), employees, leaves };
  }));

  res.json(result);
};
exports.publishRota = async (req, res) => {
  const rota = await Rota.findById(req.params.id);
  if (!rota) return res.status(404).json({ message: 'Rota not found.' });
  if (req.user.role === 'Manager' && rota.department !== req.user.department) return res.status(403).json({ message: 'Outside your department.' });
  if (rota.status !== 'Draft') return res.status(400).json({ message: 'Only draft rotas can be published.' });
  rota.status = 'Published'; rota.publishedBy = req.user._id; rota.publishedAt = new Date(); await rota.save();
  await audit(req.user._id, 'Rota published', 'Rota', rota._id); res.json(rota);
};

exports.deleteRota = async (req, res) => {
  const rota = await Rota.findById(req.params.id);
  if (!rota) return res.status(404).json({ message: 'Rota not found.' });
  if (req.user.role === 'Manager' && rota.department !== req.user.department) return res.status(403).json({ message: 'Outside your department.' });
  // Published rotas can be removed only by Admin. Managers may delete their own drafts.
  if (rota.status === 'Published' && req.user.role !== 'Admin') return res.status(403).json({ message: 'Only an Admin can delete a published rota.' });
  const assignmentIds = rota.assignments.map(a => a._id);
  await Swap.deleteMany({ assignment: { $in: assignmentIds } });
  await Rota.deleteOne({ _id: rota._id });
  await audit(req.user._id, `Rota ${rota.status.toLowerCase()} deleted`, 'Rota', rota._id, { department: rota.department, startDate: rota.startDate, endDate: rota.endDate });
  res.json({ message: 'Rota deleted successfully.' });
};

exports.swapRequest = async (req, res) => {
  const { assignment: assignmentId, requestedWith: requestedWithId, note, emergency } = req.body;
  if (!assignmentId || !requestedWithId) return res.status(400).json({ message: 'Select a shift and an employee to swap with.' });
  if (emergency !== undefined && typeof emergency !== 'boolean') return res.status(400).json({ message: 'Emergency must be a boolean value.' });
  if (id(req.user._id) === String(requestedWithId)) return res.status(400).json({ message: 'You cannot request a swap with yourself.' });
  const rota = await Rota.findOne({ status: 'Published', 'assignments._id': assignmentId });
  if (!rota) return res.status(404).json({ message: 'Published shift assignment not found.' });
  const assignment = rota.assignments.id(assignmentId);
  if (id(assignment.employee) !== id(req.user._id)) return res.status(403).json({ message: 'You can only request a swap for your own shift.' });
  const partner = await User.findOne({ _id: requestedWithId, active: true, role: 'Employee', department: req.user.department });
  if (!partner) return res.status(400).json({ message: 'Choose an active employee in your department.' });
  const matchingAssignment = rota.assignments.find(item => id(item.employee) === id(partner._id) && new Date(item.date).toISOString().slice(0, 10) === new Date(assignment.date).toISOString().slice(0, 10));
  if (!matchingAssignment) return res.status(400).json({ message: 'That employee does not have a shift on the same date to exchange.' });
  const existing = await Swap.findOne({ assignment: assignmentId, status: 'Pending' });
  if (existing) return res.status(409).json({ message: 'A swap request is already pending for this shift.' });
  const swap = await Swap.create({ requester: req.user._id, assignment: assignmentId, requestedWith: partner._id, note, emergency: emergency === true });
  await audit(req.user._id, 'Shift swap requested', 'Swap', swap._id, { emergency: swap.emergency });
  res.status(201).json(swap);
};
exports.swaps = async (req, res) => {
  let filter = {};
  if (req.user.role === 'Employee') filter = { $or: [{ requester: req.user._id }, { requestedWith: req.user._id }] };
  let items = await Swap.find(filter).populate('requester requestedWith reviewedBy', 'name department').sort({ emergency: -1, createdAt: -1 });
  if (req.user.role === 'Manager') items = items.filter(item => item.requester?.department === req.user.department && item.requestedWith?.department === req.user.department);
  const rotas = await Rota.find({ 'assignments._id': { $in: items.map(item => item.assignment) } }).populate('assignments.shift');
  const assignmentMap = new Map();
  rotas.forEach(rota => rota.assignments.forEach(assignment => assignmentMap.set(id(assignment._id), { date: assignment.date, shift: assignment.shift, department: assignment.department || rota.department })));
  res.json(items.map(item => ({ ...item.toObject(), shiftDetails: assignmentMap.get(id(item.assignment)) || null })));
};
exports.reviewSwap = async (req, res) => {
  if (!['Approved', 'Rejected'].includes(req.body.status)) return res.status(400).json({ message: 'Status must be Approved or Rejected.' });
  const swap = await Swap.findById(req.params.id).populate('requester requestedWith');
  if (!swap) return res.status(404).json({ message: 'Swap request not found.' });
  if (req.user.role === 'Employee') return res.status(403).json({ message: 'Only a manager or admin can review swap requests.' });
  if (req.user.role === 'Manager' && (swap.requester.department !== req.user.department || swap.requestedWith.department !== req.user.department)) return res.status(403).json({ message: 'Outside your department.' });
  if (swap.status !== 'Pending') return res.status(400).json({ message: 'This request has already been reviewed.' });
  if (req.body.status === 'Approved') {
    const rota = await Rota.findOne({ status: 'Published', 'assignments._id': swap.assignment });
    if (!rota) return res.status(404).json({ message: 'The published rota for this shift no longer exists.' });
    const requestedAssignment = rota.assignments.id(swap.assignment);
    const partnerAssignment = rota.assignments.find(item => id(item.employee) === id(swap.requestedWith._id) && new Date(item.date).toISOString().slice(0, 10) === new Date(requestedAssignment.date).toISOString().slice(0, 10));
    if (!requestedAssignment || !partnerAssignment) return res.status(400).json({ message: 'The two employees must both have a shift on the same date.' });
    const swapDate = new Date(requestedAssignment.date);
    const leaveConflict = await Leave.findOne({
      employee: { $in: [swap.requester._id, swap.requestedWith._id] },
      status: { $in: ['Approved', 'Pending'] },
      startDate: { $lte: new Date(swapDate.getTime() + 24 * 60 * 60 * 1000 - 1) },
      endDate: { $gte: swapDate }
    });
    if (leaveConflict) return res.status(400).json({ message: 'Cannot approve this swap because one of the employees has pending or approved leave on that date.' });
    const employeeId = requestedAssignment.employee;
    requestedAssignment.employee = partnerAssignment.employee;
    partnerAssignment.employee = employeeId;
    await rota.save();
  }
  swap.status = req.body.status; swap.reviewedBy = req.user._id; await swap.save();
  await audit(req.user._id, `Shift swap ${swap.status.toLowerCase()}`, 'Swap', swap._id);
  res.json(swap);
};
exports.dashboard = async (req, res) => {
  const employeeFilter = { active: true, role: 'Employee' };
  let leaveFilter = {};
  let rotaFilter = { status: 'Published' };
  if (req.user.role === 'Manager') { employeeFilter.department = req.user.department; rotaFilter.department = req.user.department; }
  if (req.user.role === 'Employee') leaveFilter.employee = req.user._id;
  else if (req.user.role === 'Manager') {
    const departmentUsers = await User.find({ department: req.user.department }).distinct('_id');
    leaveFilter.employee = { $in: departmentUsers };
  }
  const [employees, pendingLeaves, approvedLeaves, publishedRotas, myPending] = await Promise.all([
    User.countDocuments(employeeFilter), Leave.countDocuments({ ...leaveFilter, status: 'Pending' }),
    Leave.countDocuments({ ...leaveFilter, status: 'Approved' }), Rota.countDocuments(rotaFilter),
    Leave.countDocuments({ employee: req.user._id, status: 'Pending' })
  ]);
  res.json({ employees, pendingLeaves, approvedLeaves, publishedRotas, myPendingLeaves: myPending });
};
exports.exportLeaves = async (req, res) => {
  const filter = req.user.role === 'Manager' ? {} : {};
  let rows = await Leave.find(filter).populate('employee', 'name email department');
  if (req.user.role === 'Manager') rows = rows.filter(l => l.employee?.department === req.user.department);
  const esc = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = ['Employee,Email,Department,Type,Start,End,Status', ...rows.map(l => [l.employee?.name, l.employee?.email, l.employee?.department, l.type, l.startDate?.toISOString().slice(0, 10), l.endDate?.toISOString().slice(0, 10), l.status].map(esc).join(','))].join('\n');
  res.type('text/csv').attachment('leave-report.csv').send(csv);
};
