const express = require('express');
const { getDb } = require('../db/database');
const { verifyPassword, createJWT } = require('../services/crypto');
const { optionalAuth } = require('../middleware/auth');

function createAuthRouter(config) {
  const router = express.Router();

  router.post('/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Bad Request', message: '请输入用户名和密码' });
    }

    const db = getDb();
    const user = db
      .prepare('SELECT username, password_hash FROM admin_credentials WHERE username = ?')
      .get(username);

    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Auth Failed', message: '账号或密码错误' });
    }

    db.prepare('UPDATE admin_credentials SET last_login = ? WHERE username = ?')
      .run(Math.floor(Date.now() / 1000), username);

    const token = createJWT({ username }, config.JWT_SECRET, config.TOKEN_EXPIRY_MS);
    return res.json({ success: true, token, username });
  });

  router.get('/status', optionalAuth(config), (req, res) => {
    res.json({
      authenticated: !!req.user,
      username: req.user?.username || null,
    });
  });

  return router;
}

module.exports = { createAuthRouter };
