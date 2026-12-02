const path = require('path');
const express = require('express');
const { getConfig } = require('./config/env');
const { initDatabase } = require('./db/database');
const { createAuthRouter } = require('./routes/auth');
const { createPortalRouter } = require('./routes/portal');
const { createAdminRouter } = require('./routes/admin');

const config = getConfig();
initDatabase(config);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

const assetsDir = path.resolve(__dirname, '../assets');
const viewsDir = path.resolve(__dirname, '../views');

app.use('/assets', express.static(assetsDir, { maxAge: '7d' }));
app.get('/favicon.svg', (_req, res) => res.sendFile(path.join(assetsDir, 'favicon.svg')));

app.use('/api/auth', createAuthRouter(config));
app.use('/api', createPortalRouter(config));
app.use('/api/admin', createAdminRouter(config));

app.get(['/', '/index.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(viewsDir, 'index.html'));
});

app.get(config.LOGIN_ROUTE, (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(viewsDir, 'login.html'));
});

app.get(['/admin', '/admin.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(viewsDir, 'admin.html'));
});

app.use((_req, res) => res.status(404).send('Not Found'));

app.listen(config.PORT, config.HOST, () => {
  console.log(`[Portal] 服务已启动: http://${config.HOST}:${config.PORT}`);
  console.log(`[Portal] 管理员登录入口: ${config.LOGIN_ROUTE}`);
});
