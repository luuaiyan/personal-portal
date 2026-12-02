const { verifyJWT } = require('../services/crypto');
const { getDb } = require('../db/database');

function extractUser(req, config) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifyJWT(token, config.JWT_SECRET);
  if (!payload || !payload.username) return null;

  const db = getDb();
  const admin = db
    .prepare('SELECT username FROM admin_credentials WHERE username = ?')
    .get(payload.username);
  return admin ? payload : null;
}

function optionalAuth(config) {
  return (req, _res, next) => {
    req.user = extractUser(req, config);
    next();
  };
}

function requireAdmin(config) {
  return (req, res, next) => {
    const user = extractUser(req, config);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized', message: '请先登录管理员账号' });
    }
    req.user = user;
    next();
  };
}

module.exports = { optionalAuth, requireAdmin };
