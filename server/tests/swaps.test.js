const test = require('node:test');
const assert = require('node:assert/strict');
const { Audit, Leave, Rota, Swap, User } = require('../models');
const core = require('../controllers/core');

const originalMethods = {
  auditCreate: Audit.create,
  rotaFindOne: Rota.findOne,
  rotaFind: Rota.find,
  swapCreate: Swap.create,
  swapFind: Swap.find,
  swapFindById: Swap.findById,
  swapFindOne: Swap.findOne,
  leaveFindOne: Leave.findOne,
  userFindOne: User.findOne
};

test.afterEach(() => {
  Audit.create = originalMethods.auditCreate;
  Rota.findOne = originalMethods.rotaFindOne;
  Rota.find = originalMethods.rotaFind;
  Swap.create = originalMethods.swapCreate;
  Swap.find = originalMethods.swapFind;
  Swap.findById = originalMethods.swapFindById;
  Swap.findOne = originalMethods.swapFindOne;
  Leave.findOne = originalMethods.leaveFindOne;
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
  const assignment = { _id: 'assignment-1', employee: requester._id, date, shift: 'shift-morning' };
  const partnerAssignment = { _id: 'assignment-2', employee: partner._id, date, shift: 'shift-afternoon' };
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
  Swap.findOne = async query => {
    assert.deepEqual(query.$or, [
      { assignment: { $in: [assignment._id, partnerAssignment._id] } },
      { requestedAssignment: { $in: [assignment._id, partnerAssignment._id] } }
    ]);
    return null;
  };
  Swap.create = async value => {
    createdSwap = { _id: 'swap-1', ...value };
    return createdSwap;
  };
  Audit.create = async value => { auditEvents.push(value); };

  const res = response();
  await core.swapRequest({
    user: requester,
    body: { assignment: assignment._id, requestedAssignment: partnerAssignment._id, requestedWith: partner._id, note: 'Urgent cover needed', emergency: true }
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdSwap.emergency, true);
  assert.equal(createdSwap.requestedAssignment, partnerAssignment._id);
  assert.equal(auditEvents[0].details.emergency, true);
});

test('rejects a non-boolean emergency value', async () => {
  const res = response();
  await core.swapRequest({
    user: { _id: 'employee-1', department: 'Operations' },
    body: { assignment: 'assignment-1', requestedAssignment: 'assignment-2', requestedWith: 'employee-2', emergency: 'yes' }
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /boolean/);
});

test('rejects a selected target assignment on the same shift type', async () => {
  const requester = { _id: 'employee-1', department: 'Operations' };
  const partner = { _id: 'employee-2', department: 'Operations' };
  const date = new Date('2026-12-20T00:00:00.000Z');
  const assignments = [
    { _id: 'assignment-1', employee: requester._id, date, shift: 'shift-morning' },
    { _id: 'assignment-2', employee: partner._id, date, shift: 'shift-morning' }
  ];
  Rota.findOne = async () => ({ assignments: { id: assignmentId => assignments.find(item => item._id === assignmentId) } });
  User.findOne = async () => partner;

  const res = response();
  await core.swapRequest({
    user: requester,
    body: { assignment: 'assignment-1', requestedAssignment: 'assignment-2', requestedWith: partner._id }
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /different shift/);
});

test('rejects a target assignment that does not belong to the selected colleague', async () => {
  const requester = { _id: 'employee-1', department: 'Operations' };
  const partner = { _id: 'employee-2', department: 'Operations' };
  const date = new Date('2026-12-20T00:00:00.000Z');
  const assignments = [
    { _id: 'assignment-1', employee: requester._id, date, shift: 'shift-morning' },
    { _id: 'assignment-2', employee: 'employee-3', date, shift: 'shift-afternoon' }
  ];
  Rota.findOne = async () => ({ assignments: { id: assignmentId => assignments.find(item => item._id === assignmentId) } });
  User.findOne = async () => partner;

  const res = response();
  await core.swapRequest({
    user: requester,
    body: { assignment: 'assignment-1', requestedAssignment: 'assignment-2', requestedWith: partner._id }
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /same date/);
});

test('approval exchanges the exact shift assignment selected in the request', async () => {
  const requester = { _id: 'employee-1', department: 'Operations' };
  const partner = { _id: 'employee-2', department: 'Operations' };
  const date = new Date('2026-12-20T00:00:00.000Z');
  const assignments = [
    { _id: 'assignment-1', employee: requester._id, date, shift: 'shift-morning' },
    { _id: 'assignment-2', employee: partner._id, date, shift: 'shift-afternoon' },
    { _id: 'assignment-3', employee: partner._id, date, shift: 'shift-night' }
  ];
  const swap = {
    requester,
    requestedWith: partner,
    assignment: 'assignment-1',
    requestedAssignment: 'assignment-3',
    status: 'Pending',
    save: async () => {}
  };
  Rota.findOne = async () => ({
    assignments: { id: assignmentId => assignments.find(item => item._id === assignmentId) },
    save: async () => {}
  });
  Swap.findById = () => ({ populate: async () => swap });
  Leave.findOne = async () => null;
  Audit.create = async () => {};

  const res = response();
  await core.reviewSwap({
    params: { id: 'swap-1' },
    user: { _id: 'manager-1', role: 'Manager', department: 'Operations' },
    body: { status: 'Approved' }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(assignments[0].employee, partner._id);
  assert.equal(assignments[1].employee, partner._id);
  assert.equal(assignments[2].employee, requester._id);
  assert.equal(swap.status, 'Approved');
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
