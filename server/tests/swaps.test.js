const test = require('node:test');
const assert = require('node:assert/strict');
const { Audit, Rota, Swap, User } = require('../models');
const core = require('../controllers/core');

const originalMethods = {
  auditCreate: Audit.create,
  rotaFindOne: Rota.findOne,
  rotaFind: Rota.find,
  swapCreate: Swap.create,
  swapFind: Swap.find,
  swapFindOne: Swap.findOne,
  userFindOne: User.findOne
};

test.afterEach(() => {
  Audit.create = originalMethods.auditCreate;
  Rota.findOne = originalMethods.rotaFindOne;
  Rota.find = originalMethods.rotaFind;
  Swap.create = originalMethods.swapCreate;
  Swap.find = originalMethods.swapFind;
  Swap.findOne = originalMethods.swapFindOne;
  User.findOne = originalMethods.userFindOne;
});

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; }
});

test('creates an emergency swap and records the emergency audit detail', async () => {
  const requester = { _id: 'employee-1', department: 'Operations' };
  const partner = { _id: 'employee-2', department: 'Operations' };
  const date = new Date('2026-12-20T00:00:00.000Z');
  const assignment = { _id: 'assignment-1', employee: requester._id, date };
  const partnerAssignment = { _id: 'assignment-2', employee: partner._id, date };
  const assignments = [assignment, partnerAssignment];
  const auditEvents = [];
  let createdSwap;

  Rota.findOne = async () => ({
    assignments: {
      id: assignmentId => assignments.find(item => item._id === assignmentId),
      find: predicate => assignments.find(predicate)
    }
  });
  User.findOne = async () => partner;
  Swap.findOne = async () => null;
  Swap.create = async value => {
    createdSwap = { _id: 'swap-1', ...value };
    return createdSwap;
  };
  Audit.create = async value => { auditEvents.push(value); };

  const res = response();
  await core.swapRequest({
    user: requester,
    body: { assignment: assignment._id, requestedWith: partner._id, note: 'Urgent cover needed', emergency: true }
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdSwap.emergency, true);
  assert.equal(auditEvents[0].details.emergency, true);
});

test('rejects a non-boolean emergency value', async () => {
  const res = response();
  await core.swapRequest({
    user: { _id: 'employee-1', department: 'Operations' },
    body: { assignment: 'assignment-1', requestedWith: 'employee-2', emergency: 'yes' }
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /boolean/);
});

test('sorts emergency requests before other requests and then by creation time', async () => {
  let sortOptions;
  const query = {
    populate() { return this; },
    sort(options) { sortOptions = options; return Promise.resolve([]); }
  };
  Swap.find = () => query;
  Rota.find = () => ({ populate: async () => [] });

  const res = response();
  await core.swaps({ user: { _id: 'employee-1', role: 'Employee' } }, res);

  assert.deepEqual(sortOptions, { emergency: -1, createdAt: -1 });
  assert.deepEqual(res.body, []);
});
