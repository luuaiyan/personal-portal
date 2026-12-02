const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const cache = require('../services/cache');

const ALLOWED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.ico']);

function isValidHttpUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function listImagesInDir(dirPath, urlPrefix) {
  if (!fs.existsSync(dirPath)) return [];
  try {
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((d) => d.isFile() && ALLOWED_EXTS.has(path.extname(d.name).toLowerCase()))
      .map((d) => ({
        name: d.name,
        url: `${urlPrefix}/${d.name}`,
        mtime: fs.statSync(path.join(dirPath, d.name)).mtimeMs,
      }))
      .sort((a, b) => b.mtime - a.mtime);
  } catch {
    return [];
  }
}

function buildCategoryTree(db) {
  const categories = db
    .prepare('SELECT id, name, sort_order FROM nav_categories ORDER BY sort_order ASC, created_at ASC')
    .all();
  const subgroups = db
    .prepare('SELECT id, category_id, name, sort_order FROM nav_subgroups ORDER BY sort_order ASC, created_at ASC')
    .all();

  return categories.map((cat) => ({
    ...cat,
    subgroups: subgroups.filter((sub) => sub.category_id === cat.id),
  }));
}

function createAdminRouter(config) {
  const router = express.Router();
  router.use(requireAdmin(config));

  const bgDir = path.join(config.UPLOADS_DIR, 'backgrounds');
  const iconDir = path.join(config.UPLOADS_DIR, 'icons');
  fs.mkdirSync(bgDir, { recursive: true });
  fs.mkdirSync(iconDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (req, _file, cb) => {
      const targetType = req.query.type === 'icon' ? 'icons' : 'backgrounds';
      const dest = path.join(config.UPLOADS_DIR, targetType);
      fs.mkdirSync(dest, { recursive: true });
      cb(null, dest);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = ALLOWED_EXTS.has(ext) ? ext : '.png';
      const prefix = req.query.type === 'icon' ? 'icon' : 'bg';
      cb(null, `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${safeExt}`);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: 12 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (ALLOWED_EXTS.has(ext) && (file.mimetype.startsWith('image/') || ext === '.ico')) {
        cb(null, true);
      } else {
        cb(new Error('仅支持上传 png / jpg / webp / gif / svg / ico 格式图片'));
      }
    },
  });

  router.get('/overview', (_req, res) => {
    const db = getDb();
    const links = db.prepare('SELECT * FROM nav_links ORDER BY sort_order ASC, created_at ASC').all();
    const settings = db.prepare('SELECT * FROM nav_settings WHERE id = 1').get();
    const tree = buildCategoryTree(db);
    const backgrounds = listImagesInDir(bgDir, '/assets/uploads/backgrounds');
    const icons = listImagesInDir(iconDir, '/assets/uploads/icons');

    res.json({
      tree,
      links,
      settings,
      backgrounds,
      icons,
      hasGithubToken: Boolean(config.GITHUB_TOKEN),
    });
  });

  // ==================== 一级目录管理 ====================
  router.post('/categories', (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ message: '一级目录名称不能为空' });

    const db = getDb();
    const exists = db.prepare('SELECT id FROM nav_categories WHERE name = ?').get(name);
    if (exists) return res.status(400).json({ message: '该一级目录已存在' });

    const now = Math.floor(Date.now() / 1000);
    const catId = crypto.randomBytes(4).toString('hex');
    const subId = crypto.randomBytes(4).toString('hex');
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM nav_categories').get().m;

    const tx = db.transaction(() => {
      db.prepare('INSERT INTO nav_categories (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)')
        .run(catId, name, maxOrder + 1, now);
      db.prepare('INSERT INTO nav_subgroups (id, category_id, name, sort_order, created_at) VALUES (?, ?, ?, 0, ?)')
        .run(subId, catId, '默认分组', now);
    });
    tx();

    res.json({ success: true, id: catId, defaultSubgroupId: subId });
  });

  router.put('/categories/:id', (req, res) => {
    const { id } = req.params;
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ message: '一级目录名称不能为空' });

    const db = getDb();
    const conflict = db.prepare('SELECT id FROM nav_categories WHERE name = ? AND id != ?').get(name, id);
    if (conflict) return res.status(400).json({ message: '已存在同名一级目录' });

    const tx = db.transaction(() => {
      db.prepare('UPDATE nav_categories SET name = ? WHERE id = ?').run(name, id);
      db.prepare('UPDATE nav_links SET category = ? WHERE category_id = ?').run(name, id);
    });
    tx();

    res.json({ success: true });
  });

  router.delete('/categories/:id', (req, res) => {
    const { id } = req.params;
    const db = getDb();
    const { cnt } = db.prepare('SELECT COUNT(*) AS cnt FROM nav_links WHERE category_id = ?').get(id);
    if (cnt > 0) {
      return res.status(400).json({ message: `该一级目录下仍有 ${cnt} 条书签，请先移动或删除后再删目录` });
    }
    db.prepare('DELETE FROM nav_categories WHERE id = ?').run(id);
    res.json({ success: true });
  });

  router.post('/categories/reorder', (req, res) => {
    const { ids } = req.body || {};
    if (!Array.isArray(ids)) return res.status(400).json({ message: '无效的排序参数' });
    const db = getDb();
    const stmt = db.prepare('UPDATE nav_categories SET sort_order = ? WHERE id = ?');
    const tx = db.transaction((list) => list.forEach((id, idx) => stmt.run(idx, id)));
    tx(ids);
    res.json({ success: true });
  });

  // ==================== 二级目录管理 ====================
  router.post('/subgroups', (req, res) => {
    const categoryId = String(req.body?.category_id || '').trim();
    const name = String(req.body?.name || '').trim();
    if (!categoryId || !name) return res.status(400).json({ message: '所属一级目录和二级目录名称不能为空' });

    const db = getDb();
    const cat = db.prepare('SELECT id FROM nav_categories WHERE id = ?').get(categoryId);
    if (!cat) return res.status(404).json({ message: '所属一级目录不存在' });

    const exists = db.prepare('SELECT id FROM nav_subgroups WHERE category_id = ? AND name = ?').get(categoryId, name);
    if (exists) return res.status(400).json({ message: '该一级目录下已存在同名二级目录' });

    const now = Math.floor(Date.now() / 1000);
    const subId = crypto.randomBytes(4).toString('hex');
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM nav_subgroups WHERE category_id = ?').get(categoryId).m;

    db.prepare('INSERT INTO nav_subgroups (id, category_id, name, sort_order, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(subId, categoryId, name, maxOrder + 1, now);

    res.json({ success: true, id: subId });
  });

  router.put('/subgroups/:id', (req, res) => {
    const { id } = req.params;
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ message: '二级目录名称不能为空' });

    const db = getDb();
    const sub = db.prepare('SELECT id, category_id, name FROM nav_subgroups WHERE id = ?').get(id);
    if (!sub) return res.status(404).json({ message: '二级目录不存在' });
    if (sub.name === '默认分组') return res.status(400).json({ message: '内置「默认分组」不可重命名' });

    const conflict = db.prepare('SELECT id FROM nav_subgroups WHERE category_id = ? AND name = ? AND id != ?').get(sub.category_id, name, id);
    if (conflict) return res.status(400).json({ message: '同级下已存在同名二级目录' });

    const tx = db.transaction(() => {
      db.prepare('UPDATE nav_subgroups SET name = ? WHERE id = ?').run(name, id);
      db.prepare('UPDATE nav_links SET sub_group = ? WHERE subgroup_id = ?').run(name, id);
    });
    tx();

    res.json({ success: true });
  });

  router.delete('/subgroups/:id', (req, res) => {
    const { id } = req.params;
    const db = getDb();
    const sub = db.prepare('SELECT id, name FROM nav_subgroups WHERE id = ?').get(id);
    if (!sub) return res.status(404).json({ message: '二级目录不存在' });
    if (sub.name === '默认分组') return res.status(400).json({ message: '内置「默认分组」不可删除' });

    const { cnt } = db.prepare('SELECT COUNT(*) AS cnt FROM nav_links WHERE subgroup_id = ?').get(id);
    if (cnt > 0) {
      return res.status(400).json({ message: `该二级目录下仍有 ${cnt} 条书签，请先移动或删除后再删目录` });
    }

    db.prepare('DELETE FROM nav_subgroups WHERE id = ?').run(id);
    res.json({ success: true });
  });

  router.post('/subgroups/reorder', (req, res) => {
    const { ids } = req.body || {};
    if (!Array.isArray(ids)) return res.status(400).json({ message: '无效的排序参数' });
    const db = getDb();
    const stmt = db.prepare('UPDATE nav_subgroups SET sort_order = ? WHERE id = ?');
    const tx = db.transaction((list) => list.forEach((id, idx) => stmt.run(idx, id)));
    tx(ids);
    res.json({ success: true });
  });

  // ==================== 上传图片 ====================
  router.post('/upload', (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message || '图片上传失败' });
      if (!req.file) return res.status(400).json({ message: '未检测到上传文件' });
      const folder = req.query.type === 'icon' ? 'icons' : 'backgrounds';
      res.json({
        success: true,
        filename: req.file.filename,
        url: `/assets/uploads/${folder}/${req.file.filename}`,
      });
    });
  });

  router.delete('/uploads/:folder/:filename', (req, res) => {
    const folder = req.params.folder === 'icons' ? 'icons' : 'backgrounds';
    const safeName = path.basename(req.params.filename || '');
    const target = path.join(config.UPLOADS_DIR, folder, safeName);
    if (fs.existsSync(target) && fs.statSync(target).isFile()) {
      fs.unlinkSync(target);
    }
    res.json({ success: true });
  });

  // ==================== 导航书签增删改查 ====================
  function resolveCategoryAndSubgroup(db, categoryId, subgroupId) {
    let cat = categoryId ? db.prepare('SELECT id, name FROM nav_categories WHERE id = ?').get(categoryId) : null;
    if (!cat) {
      cat = db.prepare('SELECT id, name FROM nav_categories ORDER BY sort_order ASC LIMIT 1').get();
    }
    if (!cat) {
      const now = Math.floor(Date.now() / 1000);
      const cid = crypto.randomBytes(4).toString('hex');
      db.prepare('INSERT INTO nav_categories (id, name, sort_order, created_at) VALUES (?, ?, 0, ?)').run(cid, '常用站点', now);
      cat = { id: cid, name: '常用站点' };
    }

    let sub = subgroupId ? db.prepare('SELECT id, name FROM nav_subgroups WHERE id = ? AND category_id = ?').get(subgroupId, cat.id) : null;
    if (!sub) {
      sub = db.prepare('SELECT id, name FROM nav_subgroups WHERE category_id = ? ORDER BY sort_order ASC LIMIT 1').get(cat.id);
    }
    if (!sub) {
      const now = Math.floor(Date.now() / 1000);
      const sid = crypto.randomBytes(4).toString('hex');
      db.prepare('INSERT INTO nav_subgroups (id, category_id, name, sort_order, created_at) VALUES (?, ?, ?, 0, ?)').run(sid, cat.id, '默认分组', now);
      sub = { id: sid, name: '默认分组' };
    }
    return { cat, sub };
  }

  router.post('/links', (req, res) => {
    let { title, url, icon, category_id, subgroup_id, description, is_public } = req.body || {};
    title = (title || '').trim();
    url = (url || '').trim();
    if (!title || !url) return res.status(400).json({ message: '网页名称和地址不能为空' });
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (!isValidHttpUrl(url)) return res.status(400).json({ message: '请输入有效的 http/https 网址' });

    const db = getDb();
    const { cat, sub } = resolveCategoryAndSubgroup(db, category_id, subgroup_id);
    const id = crypto.randomBytes(4).toString('hex');
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM nav_links').get().m;

    db.prepare(`
      INSERT INTO nav_links (id, title, url, icon, category, sub_group, category_id, subgroup_id, description, is_public, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      title,
      url,
      (icon || '').trim(),
      cat.name,
      sub.name,
      cat.id,
      sub.id,
      (description || '').trim(),
      is_public ? 1 : 0,
      maxOrder + 1,
      Math.floor(Date.now() / 1000)
    );

    res.json({ success: true, id });
  });

  router.put('/links/:id', (req, res) => {
    const { id } = req.params;
    let { title, url, icon, category_id, subgroup_id, description, is_public } = req.body || {};
    title = (title || '').trim();
    url = (url || '').trim();
    if (!title || !url) return res.status(400).json({ message: '网页名称和地址不能为空' });
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (!isValidHttpUrl(url)) return res.status(400).json({ message: '请输入有效的 http/https 网址' });

    const db = getDb();
    const { cat, sub } = resolveCategoryAndSubgroup(db, category_id, subgroup_id);

    db.prepare(`
      UPDATE nav_links
      SET title = ?, url = ?, icon = ?, category = ?, sub_group = ?, category_id = ?, subgroup_id = ?, description = ?, is_public = ?
      WHERE id = ?
    `).run(
      title,
      url,
      (icon || '').trim(),
      cat.name,
      sub.name,
      cat.id,
      sub.id,
      (description || '').trim(),
      is_public ? 1 : 0,
      id
    );

    res.json({ success: true });
  });

  router.delete('/links/:id', (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM nav_links WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  });

  router.post('/links/:id/visibility', (req, res) => {
    const { is_public } = req.body || {};
    const db = getDb();
    db.prepare('UPDATE nav_links SET is_public = ? WHERE id = ?')
      .run(is_public ? 1 : 0, req.params.id);
    res.json({ success: true });
  });

  router.post('/links/reorder', (req, res) => {
    const { ids } = req.body || {};
    if (!Array.isArray(ids)) return res.status(400).json({ message: '无效的排序数组' });
    const db = getDb();
    const stmt = db.prepare('UPDATE nav_links SET sort_order = ? WHERE id = ?');
    const tx = db.transaction((list) => list.forEach((id, idx) => stmt.run(idx, id)));
    tx(ids);
    res.json({ success: true });
  });

  // ==================== 全局外观与 GitHub 设置 ====================
  router.post('/settings', (req, res) => {
    const {
      site_title,
      bg_url,
      bg_blur,
      bg_overlay_opacity,
      card_opacity,
      layout_mode,
      github_username,
      github_public,
      github_limit,
    } = req.body || {};

    const cleanBlur = Math.min(Math.max(parseInt(bg_blur ?? 6, 10) || 0, 0), 40);
    const cleanOverlay = Math.min(Math.max(parseFloat(bg_overlay_opacity ?? 0.45) || 0, 0), 0.95);
    const cleanCard = Math.min(Math.max(parseFloat(card_opacity ?? 0.40) || 0.05, 0.05), 0.95);
    const cleanLimit = Math.min(Math.max(parseInt(github_limit ?? 6, 10) || 6, 1), 20);
    const cleanLayout = layout_mode === 'rows' ? 'rows' : 'columns';

    const db = getDb();
    db.prepare(`
      UPDATE nav_settings
      SET site_title = ?, bg_url = ?, bg_blur = ?, bg_overlay_opacity = ?, card_opacity = ?,
          layout_mode = ?, github_username = ?, github_public = ?, github_limit = ?, updated_at = ?
      WHERE id = 1
    `).run(
      (site_title || 'Personal Portal').trim(),
      (bg_url || '').trim(),
      cleanBlur,
      cleanOverlay,
      cleanCard,
      cleanLayout,
      (github_username || '').trim(),
      github_public ? 1 : 0,
      cleanLimit,
      Math.floor(Date.now() / 1000)
    );

    cache.clear();
    res.json({ success: true });
  });

  return router;
}

module.exports = { createAdminRouter };
