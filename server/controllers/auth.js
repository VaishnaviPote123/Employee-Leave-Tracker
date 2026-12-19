const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User } = require('../models');
const departments = require('../config/departments');
const automation = require('../services/automation');

exports.register = async (req, res) => {
  try {
    const { name, email, password, department, requestedRole = 'Employee' } = req.body;
    if (!name?.trim() || !email?.trim() || !password || password.length < 8) {
      return res.status(400).json({ message: 'Name, email and password (at least 8 characters) are required.' });
    }
    if (!departments.includes(department)) return res.status(400).json({ message: 'Select a department from the available list.' });
    if (!['Employee', 'Manager', 'Admin'].includes(requestedRole)) return res.status(400).json({ message: 'Select a valid role.' });
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.findOne({ email: normalizedEmail })) return res.status(409).json({ message: 'Email already registered.' });
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: await bcrypt.hash(password, 12),
      department,
      role: 'Employee',
      requestedRole: requestedRole === 'Employee' ? undefined : requestedRole
    });
    const rotaSync = await automation.addEmployeeToRotas(user, null);
    const message = requestedRole === 'Employee'
      ? 'Employee account created. Please sign in.'
      : `Employee account created. Your ${requestedRole} role request is pending Admin review.`;
    const rotaWarning = rotaSync.warnings.length ? ' One or more existing rotas could not be updated.' : '';
    res.status(201).json({ message: `${message}${rotaWarning}`, user: { id: user._id, name: user.name, email: user.email, department: user.department, role: user.role, requestedRole: user.requestedRole } });
  } catch (error) { res.status(500).json({ message: error.code === 11000 ? 'Email already registered.' : 'Unable to create account.' }); }
};

exports.login = async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await User.findOne({ email });
    if (!user || !user.active || !await bcrypt.compare(req.body.password || '', user.password)) return res.status(401).json({ message: 'Invalid email or password, or account is inactive.' });
    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured.');
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '12h' });
    res.json({ token, user: { id: user._id, _id: user._id, name: user.name, email: user.email, role: user.role, department: user.department } });
  } catch (error) { res.status(500).json({ message: 'Unable to sign in.' }); }
};
