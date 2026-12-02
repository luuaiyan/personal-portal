import { escapeHtml } from '../core/api.js?v=6';
import { iconSvg } from '../../vendor/icons.min.js?v=6';

function renderIcon(icon, url, title, sizeClass = 'w-6 h-6') {
  const clean = (icon || '').trim();
  if (clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('/')) {
    return `<img src="${escapeHtml(clean)}" alt="${escapeHtml(title)}" loading="lazy" />`;
  }
  if (clean) {
    return iconSvg(clean, sizeClass);
  }
  const proxyUrl = `/api/favicon?url=${encodeURIComponent(url)}`;
  return `<img src="${proxyUrl}" alt="${escapeHtml(title)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block'" /><span style="display:none">${iconSvg('globe', sizeClass)}</span>`;
}

function renderAppCard(item) {
  const isPrivate = item.is_public === 0;
  let host = item.url;
  try { host = new URL(item.url).host; } catch {}
  return `
    <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="app-item">
      <div class="app-icon-box">
        ${renderIcon(item.icon, item.url, item.title, 'w-6 h-6')}
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5">
          <span class="app-title truncate">${escapeHtml(item.title)}</span>
          ${isPrivate ? `<span class="private-dot" title="仅管理员可见">${iconSvg('lock', 'w-3 h-3')}</span>` : ''}
        </div>
        <div class="app-sub truncate">${escapeHtml(item.description || host)}</div>
      </div>
    </a>
  `;
}

function renderBookmarkRow(item) {
  const isPrivate = item.is_public === 0;
  return `
    <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="bookmark-row" title="${escapeHtml(item.description || item.url)}">
      <span class="bookmark-icon">${renderIcon(item.icon, item.url, item.title, 'w-4 h-4')}</span>
      <span class="truncate flex-1">${escapeHtml(item.title)}</span>
      ${isPrivate ? `<span class="private-dot" title="仅管理员可见">${iconSvg('lock', 'w-3 h-3')}</span>` : ''}
    </a>
  `;
}

export function renderLinkGrid(container, links = [], layoutMode = 'columns', tree = []) {
  if (!container) return;

  if (!links.length) {
    container.innerHTML = `<div class="glass-panel text-center text-sm opacity-60 py-4">暂无可展示的导航链接</div>`;
    return;
  }

  const categories = new Map();
  if (Array.isArray(tree)) {
    for (const cat of tree) {
      const subMap = new Map();
      if (Array.isArray(cat.subgroups)) {
        for (const sub of cat.subgroups) {
          subMap.set(sub.name, []);
        }
      }
      categories.set(cat.name, subMap);
    }
  }

  for (const item of links) {
    const catName = (item.category || '常用站点').trim();
    const subName = (item.sub_group || '默认分组').trim();
    if (!categories.has(catName)) categories.set(catName, new Map());
    const subMap = categories.get(catName);
    if (!subMap.has(subName)) subMap.set(subName, []);
    subMap.get(subName).push(item);
  }

  let html = '';

  for (const [catName, subMap] of categories.entries()) {
    const nonEmptySubs = Array.from(subMap.entries()).filter(([, list]) => list.length > 0);
    if (nonEmptySubs.length === 0) continue;

    const totalCount = nonEmptySubs.reduce((s, [, list]) => s + list.length, 0);
    const hasCustomSubGroups =
      nonEmptySubs.length > 1 || (nonEmptySubs.length === 1 && nonEmptySubs[0][0] !== '默认分组');

    let panelBody = '';

    if (!hasCustomSubGroups) {
      const allItems = nonEmptySubs[0][1];
      panelBody = `<div class="app-grid">${allItems.map(renderAppCard).join('')}</div>`;
    } else if (layoutMode === 'columns') {
      panelBody = `
        <div class="subgroup-columns">
          ${nonEmptySubs.map(([subName, items]) => `
            <div>
              <div class="subgroup-col-title">
                <span>${escapeHtml(subName)}</span>
                <span class="text-xs opacity-60 num-font">${items.length}</span>
              </div>
              <div class="bookmark-list">
                ${items.map(renderBookmarkRow).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      panelBody = `
        <div class="subgroup-rows">
          ${nonEmptySubs.map(([subName, items]) => `
            <div>
              <div class="subgroup-row-label">${escapeHtml(subName)}</div>
              <div class="app-grid">${items.map(renderAppCard).join('')}</div>
            </div>
          `).join('')}
        </div>
      `;
    }

    html += `
      <section class="section-block">
        <div class="section-header">
          <h2 class="section-title">
            <span>${escapeHtml(catName)}</span>
            <span class="section-count num-font">${totalCount}</span>
          </h2>
        </div>
        <div class="glass-panel">
          ${panelBody}
        </div>
      </section>
    `;
  }

  container.innerHTML = html || `<div class="glass-panel text-center text-sm opacity-60 py-4">暂无可展示的导航链接</div>`;
}
