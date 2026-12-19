const test = require('node:test');
const assert = require('node:assert/strict');
const cron = require('node-cron');
const { Audit, Rota } = require('../models');
const automation = require('../services/automation');
const rotaEngine = require('../services/rotaEngine');

const originalMethods = {
  auditCreate: Audit.create,
  rotaFind: Rota.find,
  rotaFindOne: Rota.findOne,
  rotaPreviewEmployeeAssignments: rotaEngine.previewEmployeeAssignments,
  rotaGenerate: rotaEngine.generate,
  cronSchedule: cron.schedule
};

test.afterEach(() => {
  Audit.create = originalMethods.auditCreate;
  Rota.find = originalMethods.rotaFind;
  Rota.findOne = originalMethods.rotaFindOne;
  rotaEngine.previewEmployeeAssignments = originalMethods.rotaPreviewEmployeeAssignments;
  rotaEngine.generate = originalMethods.rotaGenerate;
  cron.schedule = originalMethods.cronSchedule;
});

test('generates and publishes the upcoming Monday-Sunday rota', async () => {
  const now = new Date('2026-12-19T12:30:00.000Z');
  const start = new Date('2026-12-21T00:00:00.000Z');
  const end = new Date('2026-12-27T00:00:00.000Z');
  const rota = {
    _id: 'rota-next-week',
    status: 'Draft',
    publishedAt: null,
    saved: false,
    async save() { this.saved = true; }
  };
  let generation;
  let auditEvent;

  Rota.findOne = async query => {
    assert.deepEqual(query, {
      status: 'Published',
      startDate: { $lte: end },
      endDate: { $gte: start }
    });
    return null;
  };
  rotaEngine.generate = async options => {
    generation = options;
    return rota;
  };
  Audit.create = async event => { auditEvent = event; };

  const result = await automation.publishNextWeek(now);

  assert.equal(result, rota);
  assert.deepEqual(generation, { startDate: start, endDate: end, department: 'All', actor: null });
  assert.equal(rota.status, 'Published');
  assert.equal(rota.publishedAt, now);
  assert.equal(rota.saved, true);
  assert.equal(auditEvent.action, 'Weekly rota auto-published');
});

test('does not publish another rota when a published rota overlaps next week', async () => {
  Rota.findOne = async () => ({ _id: 'existing-published-rota' });
  rotaEngine.generate = async () => {
    assert.fail('Should not generate a duplicate rota');
  };

  const result = await automation.publishNextWeek(new Date('2026-12-19T12:30:00.000Z'));

  assert.equal(result, null);
});

test('schedules automatic publication for Saturday at 18:00 Asia/Kolkata', () => {
  let scheduled;
  cron.schedule = (expression, callback, options) => {
    scheduled = { expression, callback, options };
    return scheduled;
  };

  automation.startWeeklyJob();

  assert.equal(scheduled.expression, '0 18 * * 6');
  assert.equal(scheduled.options.timezone, 'Asia/Kolkata');
});

test('adds a new employee to existing rotas without changing other assignments or duplicating dates', async () => {
  const now = new Date();
  const offset = (8 - now.getUTCDay()) % 7 || 7;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
  const secondDay = new Date(start);
  secondDay.setUTCDate(secondDay.getUTCDate() + 1);
  const thirdDay = new Date(start);
  thirdDay.setUTCDate(thirdDay.getUTCDate() + 2);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  const employeeId = 'new-employee';
  const existingAssignment = { employee: employeeId, date: secondDay, shift: 'shift-morning' };
  const rota = {
    _id: 'rota-published',
    startDate: start,
    endDate: end,
    department: 'Operations',
    status: 'Published',
    assignments: [existingAssignment],
    saved: false,
    async save() { this.saved = true; }
  };
  let auditEvent;

  Rota.find = async query => {
    assert.deepEqual(query.status, { $in: ['Draft', 'Published'] });
    assert.deepEqual(query.department, { $in: ['All', 'Operations'] });
    return [rota];
  };
  rotaEngine.previewEmployeeAssignments = async options => {
    assert.equal(options.startDate.toISOString(), start.toISOString());
    assert.equal(options.department, 'Operations');
    assert.equal(String(options.employeeId), employeeId);
    return [
      { employee: employeeId, date: start, shift: 'shift-morning' },
      { employee: employeeId, date: secondDay, shift: 'shift-morning' },
      { employee: employeeId, date: thirdDay, shift: 'shift-afternoon' }
    ];
  };
  Audit.create = async event => { auditEvent = event; };

  const result = await automation.addEmployeeToRotas({
    _id: employeeId,
    role: 'Employee',
    active: true,
    department: 'Operations'
  }, { _id: 'manager-1' });

  assert.equal(result.updated, 1);
  assert.deepEqual(result.warnings, []);
  assert.equal(rota.assignments.length, 3);
  assert.equal(rota.assignments[0], existingAssignment);
  assert.equal(rota.saved, true);
  assert.equal(auditEvent.action, 'Employee added to rota');
});
