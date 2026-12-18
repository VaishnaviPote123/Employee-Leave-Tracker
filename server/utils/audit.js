const {Audit}=require('../models'); module.exports=(actor,action,entityType,entityId,details={})=>Audit.create({actor,action,entityType,entityId:String(entityId||''),details});
