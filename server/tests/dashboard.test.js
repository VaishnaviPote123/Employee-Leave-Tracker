const test = require('node:test');
const assert = require('node:assert/strict');
const { Leave, Rota, User } = require('../models');
const core = require('../controllers/core');

const originalMethods = {
  userCountDocuments: User.countDocuments,
  leaveCountDocuments: Leave.countDocuments,
  rotaCountDocuments: Rota.countDocuments
};

test.afterEach(() => {
  User.countDocuments = originalMethods.userCountDocuments;
  Leave.countDocuments = originalMethods.leaveCountDocuments;
  Rota.countDocuments = originalMethods.rotaCountDocuments;
});

const response = () => ({
  body: null,
  json(body) { this.body = body; return this; }
});

test('deducts one from the balance for each approved leave request in the current year', async () => {
  const employeeId = 'employee-1';
  const year = new Date().getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const nextYearStart = new Date(Date.UTC(year + 1, 0, 1));

  User.countDocuments = async () => 0;
  Leave.countDocuments = async query => {
    if (query.startDate) {
      assert.equal(query.employee, employeeId);
      assert.equal(query.status, 'Approved');
      assert.deepEqual(query.startDate, { $gte: yearStart, $lt: nextYearStart });
      return 1;
    }
    return query.status === 'Approved' ? 1 : 0;
  };
  Rota.countDocuments = async () => 1;

  const res = response();
  await core.dashboard({ user: { _id: employeeId, role: 'Employee' } }, res);

  assert.deepEqual(res.body.leaveBalance, { year, allowance: 40, used: 1, remaining: 39 });
});
