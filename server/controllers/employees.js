const mongoose = require('mongoose');
const { User, Leave, Balance, Swap, Rota, Audit } = require('../models');
const audit = require('../utils/audit');
const automation = require('../services/automation');

const isAdmin = (user) => user.role === 'Admin';
const sameDepartment = (actor, target) => isAdmin(actor) || String(actor.department || '') === String(target.department || '');
const safeUser = (query) => query.select('-password').sort({ name: 1 });

exports.list = async (req, res) => {
  const filter = isAdmin(req.user)
    ? {}
    : { department: req.user.department, role: { $in: ['Employee', 'Manager'] } };
  const users = await safeUser(User.find(filter));
  res.json(isAdmin(req.user) ? users : users.map(user => {
    const output = user.toObject();
    delete output.requestedRole;
    return output;
  }));
};

exports.create = async (req, res) => {
  const { name, email, password, department, role, skills, weeklyHourLimit, minRestHours } = req.body;
  if (!name?.trim() || !email?.trim() || !password || password.length < 8) {
    return res.status(400).json({ message: 'Name, valid email and password (at least 8 characters) are required.' });
  }
  const targetDepartment = isAdmin(req.user) ? (department || 'General') : req.user.department;
  const targetRole = role || 'Employee';
  if (!['Employee', 'Manager', 'Admin'].includes(targetRole)) return res.status(400).json({ message: 'Invalid role.' });
  if (!isAdmin(req.user) && targetRole === 'Admin') return res.status(403).json({ message: 'Managers cannot assign the Admin role.' });
  const normalizedEmail = email.trim().toLowerCase();
  if (await User.findOne({ email: normalizedEmail })) return res.status(409).json({ message: 'Email is already registered.' });
  const bcrypt = require('bcryptjs');
  const user = await User.create({
    name: name.trim(), email: normalizedEmail, password: await bcrypt.hash(password, 12),
    department: targetDepartment, role: targetRole,
    skills: Array.isArray(skills) ? skills : [],
    weeklyHourLimit: Number(weeklyHourLimit) || 40,
    minRestHours: Number(minRestHours) || 11,
    active: true
  });
  await audit(req.user._id, 'Employee created', 'User', user._id, { email: user.email, role: user.role, department: user.department });
  const output = user.toObject(); delete output.password;
  if (user.role === 'Employee') {
    const rotaSync = await automation.addEmployeeToRotas(user, req.user);
    output.rotasUpdated = rotaSync.updated;
    if (rotaSync.warnings.length) output.rotaSyncWarning = 'Employee created, but one or more rotas could not be updated.';
  }
  res.status(201).json(output);
};

exports.update = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid employee id.' });
  const target = await User.findById(req.params.id);
  if (!target || (!isAdmin(req.user) && target.role === 'Admin')) return res.status(404).json({ message: 'Employee not found.' });
  if (String(target._id) === String(req.user._id)) return res.status(400).json({ message: 'You cannot edit your own employee account here.' });
  if (!sameDepartment(req.user, target)) return res.status(403).json({ message: 'You can manage employees only in your own department.' });
  const allowed = ['name', 'department', 'skills', 'weeklyHourLimit', 'minRestHours', 'role', 'active'];
  for (const key of allowed) if (req.body[key] !== undefined) target[key] = req.body[key];
  if (isAdmin(req.user) && req.body.role !== undefined) target.requestedRole = undefined;
  if (!isAdmin(req.user)) {
    target.department = req.user.department;
    if (target.role === 'Admin') return res.status(403).json({ message: 'Managers cannot assign the Admin role.' });
  }
  if (!['Employee', 'Manager', 'Admin'].includes(target.role)) return res.status(400).json({ message: 'Invalid role.' });
  if (!isAdmin(req.user) && target.role === 'Admin') return res.status(403).json({ message: 'Managers cannot assign the Admin role.' });
  if (target.name) target.name = target.name.trim();
  await target.save();
  await audit(req.user._id, 'Employee updated', 'User', target._id, { changedFields: Object.keys(req.body) });
  const output = target.toObject(); delete output.password;
  res.json(output);
};

exports.reviewRoleRequest = async (req, res) => {
  const { status } = req.body;
  if (!['Approved', 'Rejected'].includes(status)) return res.status(400).json({ message: 'Status must be Approved or Rejected.' });
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid employee id.' });
  const target = await User.findById(req.params.id);
  if (!target || !target.requestedRole) return res.status(404).json({ message: 'Role request not found.' });
  if (status === 'Approved') target.role = target.requestedRole;
  const requestedRole = target.requestedRole;
  target.requestedRole = undefined;
  await target.save();
  await audit(req.user._id, `Role request ${status.toLowerCase()}`, 'User', target._id, { requestedRole });
  const output = target.toObject(); delete output.password;
  res.json(output);
};

exports.remove = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid employee id.' });
  const target = await User.findById(req.params.id);
  if (!target || (!isAdmin(req.user) && target.role === 'Admin')) return res.status(404).json({ message: 'Employee not found.' });
  if (String(target._id) === String(req.user._id)) return res.status(400).json({ message: 'You cannot delete your own account.' });
  if (!sameDepartment(req.user, target)) return res.status(403).json({ message: 'You can delete employees only in your own department.' });
  if (target.role === 'Admin' && await User.countDocuments({ role: 'Admin', active: true }) <= 1) return res.status(400).json({ message: 'The last active Admin account cannot be deleted.' });
  const userId = target._id;
  const relatedRotas = await Rota.find({ 'assignments.employee': userId }).select('_id');
  const rotaIds = relatedRotas.map(r => r._id);
  const assignments = await Rota.aggregate([
    { $match: { _id: { $in: rotaIds } } }, { $unwind: '$assignments' },
    { $match: { 'assignments.employee': userId } }, { $project: { assignmentId: '$assignments._id' } }
  ]);
  const assignmentIds = assignments.map(a => a.assignmentId);
  await Promise.all([
    Leave.deleteMany({ employee: userId }), Balance.deleteMany({ employee: userId }),
    Swap.deleteMany({ $or: [
      { requester: userId },
      { requestedWith: userId },
      { assignment: { $in: assignmentIds } },
      { requestedAssignment: { $in: assignmentIds } }
    ] })
  ]);
  if (rotaIds.length) await Rota.updateMany({ _id: { $in: rotaIds } }, { $pull: { assignments: { employee: userId } } });
  await User.deleteOne({ _id: userId });
  await audit(req.user._id, 'Employee permanently deleted', 'User', userId, { email: target.email, department: target.department });
  res.json({ message: 'Employee permanently deleted.' });
};

exports.setActive = async (req, res) => {
  req.body.active = Boolean(req.body.active);
  return exports.update(req, res);
};
