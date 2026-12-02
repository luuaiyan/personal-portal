const path = require('path');
require('dotenv').config();

function getConfig() {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret === 'please-replace-with-a-long-random-secret-key-at-least-32-chars') {
    console.warn('[WARN] JWT_SECRET 未设置或仍为默认值，生产环境请务必在 .env 中修改！');
  }

  const rawLogin = (process.env.LOGIN || '/login').trim();
  const loginRoute = rawLogin.startsWith('/') ? rawLogin : `/${rawLogin}`;

  return {
    PORT: parseInt(process.env.PORT || '3000', 10),
    HOST: process.env.HOST || '0.0.0.0',
    USERNAME: process.env.USERNAME || 'admin',
    PASSWORD: process.env.PASSWORD || 'password',
    JWT_SECRET: jwtSecret || 'dev-fallback-secret-change-me-in-production',
    TOKEN_EXPIRY_MS: 30 * 24 * 60 * 60 * 1000,
    LOGIN_ROUTE: loginRoute,
    GITHUB_TOKEN: (process.env.GITHUB_TOKEN || '').trim(),
    DB_PATH: path.resolve(process.cwd(), process.env.DB_PATH || './data/portal.db'),
    UPLOADS_DIR: path.resolve(process.cwd(), 'assets/uploads'),
  };
}

module.exports = { getConfig };
