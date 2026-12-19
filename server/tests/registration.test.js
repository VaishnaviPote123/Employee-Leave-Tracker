const test = require('node:test');
const assert = require('node:assert/strict');
const { Audit, User } = require('../models');
const auth = require('../controllers/auth');
const employees = require('../controllers/employees');
const automation = require('../services/automation');

const originalFindOne = User.findOne;
const originalCreate = User.create;
const originalFindById = User.findById;
const originalAuditCreate = Audit.create;
const originalAddEmployeeToRotas = automation.addEmployeeToRotas;

test.beforeEach(() => {
  automation.addEmployeeToRotas = async () => ({ updated: 0, warnings: [] });
});

test.afterEach(() => {
  User.findOne = originalFindOne;
  User.create = originalCreate;
  User.findById = originalFindById;
  Audit.create = originalAuditCreate;
  automation.addEmployeeToRotas = originalAddEmployeeToRotas;
});

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; }
});

test('creates an account immediately as Employee and records an elevated role request', async () => {
  let createdUser;
  User.findOne = async () => null;
  User.create = async value => {
    createdUser = value;
    return { _id: 'employee-1', ...value };
  };
  const res = response();

  await auth.register({
    body: {
      name: 'New User',
      email: 'new@example.com',
      password: 'password123',
      department: 'Engineering',
      requestedRole: 'Manager'
    }
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdUser.role, 'Employee');
  assert.equal(createdUser.requestedRole, 'Manager');
  assert.equal(res.body.user.role, 'Employee');
  assert.match(res.body.message, /pending Admin review/);
});

test('does not honor a public role field that attempts to self-assign Admin', async () => {
  let createdUser;
  User.findOne = async () => null;
  User.create = async value => {
    createdUser = value;
    return { _id: 'employee-2', ...value };
  };
  const res = response();

  await auth.register({
    body: {
      name: 'New User',
      email: 'new@example.com',
      password: 'password123',
      department: 'Operations',
      role: 'Admin'
    }
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdUser.role, 'Employee');
  assert.equal(createdUser.requestedRole, undefined);
});

test('rejects a department outside the configured choices', async () => {
  const res = response();
  await auth.register({
    body: {
      name: 'New User',
      email: 'new@example.com',
      password: 'password123',
      department: 'Unlisted Department'
    }
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /department/i);
});

test('Admin approval grants the requested role and clears the request', async () => {
  const target = {
    _id: '0123456789abcdef01234567',
    role: 'Employee',
    requestedRole: 'Manager',
    async save() {},
    toObject() { return { _id: this._id, role: this.role, requestedRole: this.requestedRole }; }
  };
  User.findById = async () => target;
  Audit.create = async () => {};
  const res = response();

  await employees.reviewRoleRequest({
    params: { id: target._id },
    body: { status: 'Approved' },
    user: { _id: 'abcdef0123456789abcdef01', role: 'Admin' }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(target.role, 'Manager');
  assert.equal(target.requestedRole, undefined);
  assert.equal(res.body.requestedRole, undefined);
});
