const test = require('node:test');
const assert = require('node:assert/strict');
const { Audit, Balance, Leave, Rota, Swap, User } = require('../models');
const employees = require('../controllers/employees');

const originalMethods = {
  auditCreate: Audit.create,
  balanceDeleteMany: Balance.deleteMany,
  leaveDeleteMany: Leave.deleteMany,
  rotaAggregate: Rota.aggregate,
  rotaFind: Rota.find,
  rotaUpdateMany: Rota.updateMany,
  swapDeleteMany: Swap.deleteMany,
  userDeleteOne: User.deleteOne,
  userFindById: User.findById
};

test.afterEach(() => {
  Audit.create = originalMethods.auditCreate;
  Balance.deleteMany = originalMethods.balanceDeleteMany;
  Leave.deleteMany = originalMethods.leaveDeleteMany;
  Rota.aggregate = originalMethods.rotaAggregate;
  Rota.find = originalMethods.rotaFind;
  Rota.updateMany = originalMethods.rotaUpdateMany;
  Swap.deleteMany = originalMethods.swapDeleteMany;
  User.deleteOne = originalMethods.userDeleteOne;
  User.findById = originalMethods.userFindById;
});

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; }
});

test('deleting an employee removes their rota assignments and related swap references', async () => {
  const employeeId = '0123456789abcdef01234567';
  const rotaId = 'rota-1';
  const target = { _id: employeeId, role: 'Employee', department: 'Operations', email: 'gone@example.com' };
  let swapDeleteQuery;
  let rotaUpdate;

  User.findById = async () => target;
  User.deleteOne = async () => {};
  Rota.find = () => ({ select: async () => [{ _id: rotaId }] });
  Rota.aggregate = async () => [{ assignmentId: 'assignment-1' }];
  Rota.updateMany = async (filter, update) => { rotaUpdate = { filter, update }; };
  Leave.deleteMany = async () => {};
  Balance.deleteMany = async () => {};
  Swap.deleteMany = async query => { swapDeleteQuery = query; };
  Audit.create = async () => {};

  const res = response();
  await employees.remove({
    params: { id: employeeId },
    user: { _id: 'admin-1', role: 'Admin' }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(swapDeleteQuery.$or.some(filter => filter.requestedAssignment?.$in?.[0] === 'assignment-1'));
  assert.deepEqual(rotaUpdate, {
    filter: { _id: { $in: [rotaId] } },
    update: { $pull: { assignments: { employee: employeeId } } }
  });
});
