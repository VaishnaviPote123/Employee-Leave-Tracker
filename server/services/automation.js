const cron=require('node-cron');
const {Rota}=require('../models');
const {generate}=require('./rotaEngine');
exports.regenerateAffected=async(leave,actor)=>{
  const start=new Date(leave.startDate),end=new Date(leave.endDate);
  const existing=await Rota.find({status:'Published',startDate:{$lte:end},endDate:{$gte:start}});
  const drafts=await Rota.find({status:'Draft',startDate:{$lte:end},endDate:{$gte:start}});
  const ranges=new Map([...existing,...drafts].map(r=>[`${r.startDate.toISOString()}|${r.endDate.toISOString()}|${r.department}`,r]));
  for(const r of ranges.values()) await generate({startDate:r.startDate,endDate:r.endDate,department:r.department,actor});
};
exports.startWeeklyJob=()=>{
  cron.schedule('0 18 * * 0',async()=>{
    try{
      const now=new Date(), offset= (8-now.getUTCDay())%7 || 7;
      const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+offset));
      const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
      await generate({startDate:start,endDate:end,department:'All',actor:null});
      console.log('Weekly rota draft generated');
    }catch(e){console.error('Weekly rota job:',e.message);}
  },{timezone:'Asia/Kolkata'});
};
