const cron = require('node-cron');
const { Rota } = require('../models');
const audit = require('../utils/audit');
const rotaEngine = require('./rotaEngine');
const { generate } = rotaEngine;

exports.regenerateAffected = async (leave, actor) => {
  const start = new Date(leave.startDate), end = new Date(leave.endDate);
  const existing = await Rota.find({ status: 'Published', startDate: { $lte: end }, endDate: { $gte: start } });
  const drafts = await Rota.find({ status: 'Draft', startDate: { $lte: end }, endDate: { $gte: start } });
  const ranges = new Map([...existing, ...drafts].map(rota => [
    `${rota.startDate.toISOString()}|${rota.endDate.toISOString()}|${rota.department}`,
    rota
  ]));
  for (const rota of ranges.values()) {
    await generate({ startDate: rota.startDate, endDate: rota.endDate, department: rota.department, actor });
  }
};

const utcDay = value => {
  const date = new Date(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
};
const dateKey = value => utcDay(value).toISOString().slice(0, 10);

exports.addEmployeeToRotas = async (employee, actor) => {
  if (!employee || employee.role !== 'Employee' || !employee.active) return { updated: 0, warnings: [] };
  const today = utcDay(new Date());
  let rotas;
  try {
    rotas = await Rota.find({
      status: { $in: ['Draft', 'Published'] },
      department: { $in: ['All', employee.department] },
      endDate: { $gte: today }
    });
  } catch (error) {
    console.error('Could not find rotas for the new employee:', error.message);
    return { updated: 0, warnings: ['Existing rotas could not be checked.'] };
  }
  let updated = 0;
  const warnings = [];

  for (const rota of rotas) {
    try {
      const existingDates = new Set(rota.assignments
        .filter(assignment => String(assignment.employee?._id || assignment.employee) === String(employee._id))
        .map(assignment => dateKey(assignment.date)));
      const startDate = utcDay(rota.startDate) < today ? today : utcDay(rota.startDate);
      if (startDate > utcDay(rota.endDate)) continue;
      const assignments = await rotaEngine.previewEmployeeAssignments({
        startDate,
        endDate: rota.endDate,
        department: rota.department,
        employeeId: employee._id
      });
      const missingAssignments = assignments.filter(assignment => !existingDates.has(dateKey(assignment.date)));
      if (!missingAssignments.length) continue;

      rota.assignments.push(...missingAssignments);
      await rota.save();
      await audit(actor?._id || null, 'Employee added to rota', 'Rota', rota._id, {
        employee: employee._id,
        assignments: missingAssignments.length
      });
      updated += 1;
    } catch (error) {
      console.error(`Could not add employee to rota ${rota._id}:`, error.message);
      warnings.push(`Rota ${rota._id} could not be updated.`);
    }
  }

  return { updated, warnings };
};

const nextWeekRange = now => {
  const offset = (8 - now.getUTCDay()) % 7 || 7;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  return { start, end };
};

exports.publishNextWeek = async (now = new Date()) => {
  const { start, end } = nextWeekRange(now);
  const existingPublished = await Rota.findOne({
    status: 'Published',
    startDate: { $lte: end },
    endDate: { $gte: start }
  });
  if (existingPublished) {
    console.warn('Automatic rota publication skipped because a published rota already overlaps next week.');
    return null;
  }

  const rota = await rotaEngine.generate({ startDate: start, endDate: end, department: 'All', actor: null });
  if (!rota || rota.status !== 'Draft') throw new Error('Weekly rota generation did not return a draft.');
  rota.status = 'Published';
  rota.publishedAt = now;
  await rota.save();
  await audit(null, 'Weekly rota auto-published', 'Rota', rota._id, { startDate: start, endDate: end, department: 'All' });
  console.log('Weekly rota generated and published');
  return rota;
};

exports.startWeeklyJob = () => cron.schedule('0 18 * * 6', async () => {
  try {
    await exports.publishNextWeek();
  } catch (error) {
    console.error('Weekly rota job:', error.message);
  }
}, { timezone: 'Asia/Kolkata' });
