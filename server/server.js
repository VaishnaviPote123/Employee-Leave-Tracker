require('express-async-errors');
require('dotenv').config();
const express=require('express'),cors=require('cors');const connectDB=require('./config/db');
const app=express();app.use(cors({origin:process.env.CLIENT_URL||'http://localhost:5173'}));app.use(express.json({ limit: '1mb' }));
app.get('/api/health',(req,res)=>res.json({status:'ok',service:'Smart Leave Tracker'}));
app.use('/api',require('./routes'));
app.use((err,req,res,next)=>{ console.error(err); if (res.headersSent) return next(err); const status = err.status || err.statusCode || 500; res.status(status).json({ message: status >= 500 ? 'Server error. Please try again.' : err.message }); });
const port=process.env.PORT||5000;
connectDB().then(()=>{require('./services/automation').startWeeklyJob();app.listen(port,()=>console.log(`API running on ${port}`));}).catch(e=>{console.error('Database connection failed:',e.message);process.exit(1);});
