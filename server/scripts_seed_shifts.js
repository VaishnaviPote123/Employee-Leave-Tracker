require('dotenv').config();
const mongoose = require('mongoose');
const { Shift } = require('./models');

const department = (process.env.SHIFT_DEPARTMENT || 'Information Technology').trim();
const templates = [
  { name: 'Morning Shift', code: 'MOR', startTime: '09:00', endTime: '17:00', hours: 8 },
  { name: 'Afternoon Shift', code: 'AFT', startTime: '13:00', endTime: '21:00', hours: 8 },
  { name: 'Night Shift', code: 'NGT', startTime: '21:00', endTime: '05:00', hours: 8 }
];

async function seed() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing. Check server/.env');
  await mongoose.connect(process.env.MONGO_URI);
  for (const template of templates) {
    const shift = await Shift.findOneAndUpdate(
      { department, code: template.code },
      { $set: { ...template, department, active: true } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    console.log(`${shift.name} (${shift.code}) · ${shift.startTime}-${shift.endTime} · ${shift.department} · ${shift.active ? 'Active' : 'Inactive'}`);
  }
  console.log(`\nCreated/updated 3 active shift templates for ${department}.`);
}

seed().catch(error => {
  console.error('Could not seed shift templates:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (mongoose.connection.readyState) await mongoose.disconnect();
});
