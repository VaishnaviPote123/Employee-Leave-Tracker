const jwt = require('jsonwebtoken');
const { User } = require('../models');
exports.auth = async (req,res,next) => {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/,'');
    if (!token) return res.status(401).json({message:'Authentication required'});
    const decoded = jwt.verify(token,process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id).select('-password');
    if (!req.user || !req.user.active) return res.status(401).json({message:'Account unavailable'});
    next();
  } catch { res.status(401).json({message:'Invalid or expired token'}); }
};
exports.allow = (...roles) => (req,res,next) => roles.includes(req.user.role) ? next() : res.status(403).json({message:'Insufficient permissions'});
