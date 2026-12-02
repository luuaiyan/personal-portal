const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { getDb } = require('../db/database');
const { optionalAuth } = require('../middleware/auth');
const { fetchStarredReleases } = require('../services/github');

function createPortalRouter(config) {
  const router = express.Router();
  const faviconCacheDir = path.join(config.UPLOADS_DIR, 'favicons');
  if (!fs.existsSync(faviconCacheDir)) fs.mkdirSync(faviconCacheDir, { recursive: true });

  router.get('/portal', optionalAuth(config), (req, res) => {
    const db = getDb();
    const isAdmin = !!req.user;

    const settings = db.prepare('SELECT * FROM nav_settings WHERE id = 1').get() || {};
    const linksSql = isAdmin
      ? 'SELECT * FROM nav_links ORDER BY sort_order ASC, created_at ASC'
      : 'SELECT * FROM nav_links WHERE is_public = 1 ORDER BY sort_order ASC, created_at ASC';

    const links = db.prepare(linksSql).all();

    // 后端直接过滤目录树：没有可见书签（空目录或全为私有）的一级与二级目录绝不下发到前端
    const categories = db.prepare('SELECT id, name, sort_order FROM nav_categories ORDER BY sort_order ASC, created_at ASC').all();
    const subgroups = db.prepare('SELECT id, category_id, name, sort_order FROM nav_subgroups ORDER BY sort_order ASC, created_at ASC').all();

    const visibleCatNames = new Set(links.map((l) => (l.category || '常用站点').trim()));
    const visibleSubKeys = new Set(links.map((l) => `${(l.category || '常用站点').trim()}||${(l.sub_group || '默认分组').trim()}`));

    const tree = categories
      .filter((c) => visibleCatNames.has(c.name))
      .map((c) => ({
        ...c,
        subgroups: subgroups.filter((s) => s.category_id === c.id && visibleSubKeys.has(`${c.name}||${s.name}`)),
      }))
      .filter((c) => c.subgroups.length > 0);

    res.json({
      isAdmin,
      settings: {
        site_title: settings.site_title || 'Personal Portal',
        bg_url: settings.bg_url || '',
        bg_blur: settings.bg_blur ?? 6,
        bg_overlay_opacity: settings.bg_overlay_opacity ?? 0.45,
        card_opacity: settings.card_opacity ?? 0.40,
        layout_mode: settings.layout_mode || 'columns',
        github_enabled: Boolean(settings.github_username) && (isAdmin || settings.github_public === 1),
        github_username: (isAdmin || settings.github_public === 1) ? (settings.github_username || '') : '',
      },
      tree,
      links,
    });
  });

  router.get('/github/releases', optionalAuth(config), async (req, res) => {
    const db = getDb();
    const isAdmin = !!req.user;
    const settings = db
      .prepare('SELECT github_username, github_public, github_limit FROM nav_settings WHERE id = 1')
      .get();

    if (!settings || !settings.github_username) {
      return res.json({ enabled: false, items: [] });
    }
    if (!isAdmin && settings.github_public !== 1) {
      return res.json({ enabled: false, items: [] });
    }

    const forceRefresh = isAdmin && req.query.refresh === '1';

    try {
      const data = await fetchStarredReleases({
        username: settings.github_username,
        limit: settings.github_limit || 6,
        token: config.GITHUB_TOKEN,
        forceRefresh,
      });
      res.json({ enabled: true, ...data });
    } catch (err) {
      res.status(502).json({
        enabled: true,
        error: 'GitHubFetchError',
        message: err.message,
        items: [],
      });
    }
  });

  router.get('/favicon', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) return res.status(404).end();

    let parsed;
    try {
      parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return res.status(400).end();
      }
    } catch {
      return res.status(400).end();
    }

    const hostKey = crypto.createHash('md5').update(parsed.origin).digest('hex');
    const cachedMetaPath = path.join(faviconCacheDir, `${hostKey}.json`);
    const cachedBinPath = path.join(faviconCacheDir, `${hostKey}.bin`);

    if (fs.existsSync(cachedMetaPath) && fs.existsSync(cachedBinPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(cachedMetaPath, 'utf8'));
        res.setHeader('Content-Type', meta.contentType || 'image/x-icon');
        res.setHeader('Cache-Control', 'public, max-age=604800');
        return res.sendFile(cachedBinPath);
      } catch {}
    }

    try {
      const target = `${parsed.origin}/favicon.ico`;
      const resp = await fetch(target, {
        redirect: 'follow',
        signal: AbortSignal.timeout(4000),
        headers: { 'User-Agent': 'Personal-Portal-FaviconFetcher' },
      });
      if (!resp.ok) return res.status(404).end();

      const ct = (resp.headers.get('content-type') || 'image/x-icon').split(';')[0];
      if (!ct.startsWith('image/')) return res.status(404).end();

      const buf = Buffer.from(await resp.arrayBuffer());
      if (!buf.length || buf.length > 512 * 1024) return res.status(404).end();

      fs.writeFileSync(cachedBinPath, buf);
      fs.writeFileSync(cachedMetaPath, JSON.stringify({ contentType: ct, origin: parsed.origin }));

      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      return res.send(buf);
    } catch {
      return res.status(404).end();
    }
  });

  return router;
}

module.exports = { createPortalRouter };
