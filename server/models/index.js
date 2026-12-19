const mongoose = require('mongoose');
const { Schema, model } = mongoose;
const userSchema = new Schema({
  name:{type:String,required:true,trim:true}, email:{type:String,required:true,unique:true,lowercase:true},
  password:{type:String,required:true}, role:{type:String,enum:['Admin','Manager','Employee'],default:'Employee'},
  requestedRole:{type:String,enum:['Admin','Manager']}, department:{type:String,default:'General'}, skills:[String], weeklyHourLimit:{type:Number,default:40},
  minRestHours:{type:Number,default:11}, active:{type:Boolean,default:true}
},{timestamps:true});
const leaveSchema = new Schema({
  employee:{type:Schema.Types.ObjectId,ref:'User',required:true}, type:{type:String,enum:['Annual','Sick','Casual','Unpaid','Other'],default:'Annual'},
  startDate:{type:Date,required:true}, endDate:{type:Date,required:true}, reason:String,
  status:{type:String,enum:['Pending','Approved','Rejected','Cancelled'],default:'Pending'},
  reviewedBy:{type:Schema.Types.ObjectId,ref:'User'}, reviewNote:String
},{timestamps:true});
const balanceSchema = new Schema({
  employee:{type:Schema.Types.ObjectId,ref:'User',required:true}, year:{type:Number,required:true},
  annual:{type:Number,default:20}, sick:{type:Number,default:10}, casual:{type:Number,default:7}
},{timestamps:true});
const shiftSchema = new Schema({
  name:{type:String,required:true}, code:{type:String,required:true}, startTime:{type:String,required:true},
  endTime:{type:String,required:true}, hours:{type:Number,required:true}, department:{type:String,default:'General'},
  requiredSkills:[String], active:{type:Boolean,default:true}
},{timestamps:true});
const requirementSchema = new Schema({
  department:{type:String,required:true}, shift:{type:Schema.Types.ObjectId,ref:'Shift',required:true},
  dayOfWeek:{type:Number,min:0,max:6,required:true}, count:{type:Number,min:0,required:true}
},{timestamps:true});
const assignmentSchema = new Schema({
  employee:{type:Schema.Types.ObjectId,ref:'User',required:true}, shift:{type:Schema.Types.ObjectId,ref:'Shift',required:true},
  date:{type:Date,required:true}, department:String
},{timestamps:true});
const rotaSchema = new Schema({
  startDate:{type:Date,required:true}, endDate:{type:Date,required:true}, department:{type:String,default:'All'},
  status:{type:String,enum:['Draft','Published','Superseded'],default:'Draft'}, assignments:[assignmentSchema],
  shortages:[{date:Date,shiftName:String,department:String,required:Number,assigned:Number,missing:Number,reason:String}],
  generatedBy:{type:Schema.Types.ObjectId,ref:'User'}, publishedBy:{type:Schema.Types.ObjectId,ref:'User'}, publishedAt:Date, revision:{type:Number,default:1}
},{timestamps:true});
const swapSchema = new Schema({
  requester:{type:Schema.Types.ObjectId,ref:'User',required:true}, assignment:{type:Schema.Types.ObjectId,required:true},
  requestedAssignment:{type:Schema.Types.ObjectId},
  requestedWith:{type:Schema.Types.ObjectId,ref:'User'}, note:String,
  emergency:{type:Boolean,default:false},
  status:{type:String,enum:['Pending','Approved','Rejected'],default:'Pending'}, reviewedBy:{type:Schema.Types.ObjectId,ref:'User'}
},{timestamps:true});
const auditSchema = new Schema({actor:{type:Schema.Types.ObjectId,ref:'User'},action:String,entityType:String,entityId:String,details:Schema.Types.Mixed},{timestamps:true});
module.exports = {
  User:model('User',userSchema), Leave:model('Leave',leaveSchema), Balance:model('Balance',balanceSchema),
  Shift:model('Shift',shiftSchema), Requirement:model('Requirement',requirementSchema),
  Rota:model('Rota',rotaSchema), Swap:model('Swap',swapSchema), Audit:model('Audit',auditSchema)
};
