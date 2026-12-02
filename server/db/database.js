const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { hashPassword } = require('../services/crypto');

let dbInstance = null;

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function syncCategoriesFromExistingLinks(db, now) {
  const existingLinks = db
    .prepare('SELECT id, category, sub_group, category_id, subgroup_id FROM nav_links ORDER BY sort_order ASC, created_at ASC')
    .all();

  const findCat = db.prepare('SELECT id FROM nav_categories WHERE name = ?');
  const insertCat = db.prepare('INSERT INTO nav_categories (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)');
  const findSub = db.prepare('SELECT id FROM nav_subgroups WHERE category_id = ? AND name = ?');
  const insertSub = db.prepare('INSERT INTO nav_subgroups (id, category_id, name, sort_order, created_at) VALUES (?, ?, ?, ?, ?)');
  const updateLinkRefs = db.prepare('UPDATE nav_links SET category = ?, sub_group = ?, category_id = ?, subgroup_id = ? WHERE id = ?');

  let nextCatOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM nav_categories').get().m + 1;

  const tx = db.transaction(() => {
    for (const link of existingLinks) {
      const catName = (link.category || '常用站点').trim() || '常用站点';
      const subName = (link.sub_group || '默认分组').trim() || '默认分组';

      let catRow = findCat.get(catName);
      if (!catRow) {
        const newCatId = crypto.randomBytes(4).toString('hex');
        insertCat.run(newCatId, catName, nextCatOrder++, now);
        catRow = { id: newCatId };
      }

      let defaultSub = findSub.get(catRow.id, '默认分组');
      if (!defaultSub) {
        const defSubId = crypto.randomBytes(4).toString('hex');
        insertSub.run(defSubId, catRow.id, '默认分组', 0, now);
      }

      let subRow = findSub.get(catRow.id, subName);
      if (!subRow) {
        const nextSubOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM nav_subgroups WHERE category_id = ?').get(catRow.id).m + 1;
        const newSubId = crypto.randomBytes(4).toString('hex');
        insertSub.run(newSubId, catRow.id, subName, nextSubOrder, now);
        subRow = { id: newSubId };
      }

      if (link.category_id !== catRow.id || link.subgroup_id !== subRow.id || link.category !== catName || link.sub_group !== subName) {
        updateLinkRefs.run(catName, subName, catRow.id, subRow.id, link.id);
      }
    }
  });

  tx();
}

function initDatabase(config) {
  const dir = path.dirname(config.DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  for (const sub of ['', 'backgrounds', 'icons', 'favicons']) {
    const p = path.join(config.UPLOADS_DIR, sub);
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  }

  const db = new Database(config.DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_credentials (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      created_at INTEGER,
      last_login INTEGER
    );

    CREATE TABLE IF NOT EXISTS nav_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER DEFAULT 0,
      created_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS nav_subgroups (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      created_at INTEGER,
      UNIQUE(category_id, name),
      FOREIGN KEY(category_id) REFERENCES nav_categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS nav_links (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      icon TEXT DEFAULT '',
      category TEXT DEFAULT '常用站点',
      sub_group TEXT DEFAULT '默认分组',
      category_id TEXT,
      subgroup_id TEXT,
      description TEXT DEFAULT '',
      is_public INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      created_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS nav_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      site_title TEXT DEFAULT 'Personal Portal',
      bg_url TEXT DEFAULT '',
      bg_blur INTEGER DEFAULT 6,
      bg_overlay_opacity REAL DEFAULT 0.45,
      card_opacity REAL DEFAULT 0.40,
      bg_auto_adapt INTEGER DEFAULT 0,
      layout_mode TEXT DEFAULT 'columns',
      github_username TEXT DEFAULT '',
      github_public INTEGER DEFAULT 1,
      github_limit INTEGER DEFAULT 6,
      updated_at INTEGER
    );
  `);

  ensureColumn(db, 'nav_links', 'sub_group', "TEXT DEFAULT '默认分组'");
  ensureColumn(db, 'nav_links', 'category_id', 'TEXT');
  ensureColumn(db, 'nav_links', 'subgroup_id', 'TEXT');
  ensureColumn(db, 'nav_settings', 'bg_auto_adapt', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'nav_settings', 'layout_mode', "TEXT DEFAULT 'columns'");

  const now = Math.floor(Date.now() / 1000);

  const adminExists = db
    .prepare('SELECT username FROM admin_credentials WHERE username = ?')
    .get(config.USERNAME);

  if (!adminExists) {
    const pwdHash = hashPassword(config.PASSWORD);
    db.prepare(
      'INSERT INTO admin_credentials (username, password_hash, created_at) VALUES (?, ?, ?)'
    ).run(config.USERNAME, pwdHash, now);
  }

  db.prepare(`
    INSERT OR IGNORE INTO nav_settings (
      id, site_title, bg_url, bg_blur, bg_overlay_opacity, card_opacity,
      bg_auto_adapt, layout_mode, github_username, github_public, github_limit, updated_at
    ) VALUES (1, 'Personal Portal', '', 6, 0.45, 0.40, 0, 'columns', '', 1, 6, ?)
  `).run(now);

  const { cnt } = db.prepare('SELECT COUNT(*) AS cnt FROM nav_links').get();
  if (cnt === 0) {
    const insert = db.prepare(`
      INSERT INTO nav_links (id, title, url, icon, category, sub_group, description, is_public, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const seed = db.transaction(() => {
      insert.run(crypto.randomBytes(4).toString('hex'), 'Google', 'https://www.google.com', 'google', '常用站点', '默认分组', 'google.com', 1, 0, now);
      insert.run(crypto.randomBytes(4).toString('hex'), 'Bing', 'https://www.bing.com', 'bing', '常用站点', '默认分组', 'bing.com', 1, 1, now);
      insert.run(crypto.randomBytes(4).toString('hex'), 'GitHub', 'https://github.com', 'github', '常用站点', '默认分组', 'github.com', 1, 2, now);
      insert.run(crypto.randomBytes(4).toString('hex'), 'Cloudflare', 'https://dash.cloudflare.com', 'cloud', '常用站点', '默认分组', 'cloudflare.com', 1, 3, now);
      insert.run(crypto.randomBytes(4).toString('hex'), 'NAS 控制台', 'https://192.168.1.2:5000', 'server', '私有服务', '个人网站', '192.168.1.2', 0, 4, now);
      insert.run(crypto.randomBytes(4).toString('hex'), 'File Browser', 'https://192.168.1.2:8080', 'folder', '私有服务', '项目服务', '文件管理', 0, 5, now);
      insert.run(crypto.randomBytes(4).toString('hex'), 'OpenWrt', 'http://192.168.1.1', 'network', '私有服务', '基础网络', '软路由后台', 0, 6, now);
    });
    seed();
  }

  syncCategoriesFromExistingLinks(db, now);

  dbInstance = db;
  return db;
}

function getDb() {
  if (!dbInstance) throw new Error('Database not initialized');
  return dbInstance;
}

module.exports = { initDatabase, getDb };
