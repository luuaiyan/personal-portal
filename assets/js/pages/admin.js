import { apiRequest, clearToken, getToken, escapeHtml } from '../core/api.js?v=6';
import { initThemeSystem, applyBackgroundSettings } from '../core/theme.js?v=6';
import { showToast } from '../core/toast.js?v=6';
import { renderNavbar } from '../components/navbar.js?v=6';
import { iconSvg } from '../../vendor/icons.min.js?v=6';

let categoryTree = [];
let adminLinks = [];
let editingLinkId = null;

// 左侧筛选状态：{ type: 'all' | 'category' | 'subgroup', categoryId: '', subgroupId: '' }
let activeFilter = { type: 'all', categoryId: '', subgroupId: '' };
let linkKeyword = '';

// 左侧目录树当前正在进行的行内编辑状态：
// null | { mode: 'add-cat' } | { mode: 'add-sub', categoryId } | { mode: 'rename-cat', id, initial } | { mode: 'rename-sub', id, initial }
let treeInlineState = null;

// 页面内嵌确认弹窗回调
let confirmOkHandler = null;

function handleUnauthorized(err) {
  if (err?.status === 401) {
    clearToken();
    window.location.replace('/');
  }
}

// ==================== 页面内嵌确认弹窗（替代浏览器原生 confirm） ====================
function openConfirmModal({ title = '确认操作', message = '', warning = '', onConfirm = null }) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;
  const warnEl = document.getElementById('confirmWarning');
  if (warning) {
    warnEl.textContent = warning;
    warnEl.classList.remove('hidden');
  } else {
    warnEl.textContent = '';
    warnEl.classList.add('hidden');
  }
  confirmOkHandler = onConfirm;
  document.getElementById('confirmModal').classList.remove('hidden');
}

function closeConfirmModal() {
  confirmOkHandler = null;
  document.getElementById('confirmModal').classList.add('hidden');
}

async function uploadImageFile(file, type) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await apiRequest(`/api/admin/upload?type=${type}`, {
    method: 'POST',
    body: formData,
  });
  return res.url;
}

async function loadOverview() {
  try {
    const data = await apiRequest('/api/admin/overview');
    categoryTree = data.tree || [];
    adminLinks = data.links || [];
    const s = data.settings || {};

    applyBackgroundSettings(s);

    if (activeFilter.type === 'category' && !categoryTree.some((c) => c.id === activeFilter.categoryId)) {
      activeFilter = { type: 'all', categoryId: '', subgroupId: '' };
    }
    if (activeFilter.type === 'subgroup') {
      const cat = categoryTree.find((c) => c.id === activeFilter.categoryId);
      if (!cat || !cat.subgroups.some((sub) => sub.id === activeFilter.subgroupId)) {
        activeFilter = { type: 'all', categoryId: '', subgroupId: '' };
      }
    }

    renderDirectoryTreeSidebar();
    renderLinksTable();
    renderBgGallery(data.backgrounds || []);

    document.getElementById('setSiteTitle').value = s.site_title || 'Personal Portal';
    document.getElementById('setBgUrl').value = s.bg_url || '';
    document.getElementById('setBgBlur').value = s.bg_blur ?? 6;
    document.getElementById('valBgBlur').textContent = `${s.bg_blur ?? 6}px`;
    document.getElementById('setBgOverlay').value = s.bg_overlay_opacity ?? 0.45;
    document.getElementById('valBgOverlay').textContent = String(s.bg_overlay_opacity ?? 0.45);
    document.getElementById('setCardOpacity').value = s.card_opacity ?? 0.40;
    document.getElementById('valCardOpacity').textContent = String(s.card_opacity ?? 0.40);
    document.getElementById('setLayoutMode').value = s.layout_mode || 'columns';

    document.getElementById('setGhUser').value = s.github_username || '';
    document.getElementById('setGhPublic').checked = s.github_public === 1;
    document.getElementById('setGhLimit').value = s.github_limit || 6;

    const tokenHint = document.getElementById('ghTokenBadge');
    if (tokenHint) {
      tokenHint.innerHTML = data.hasGithubToken
        ? '<span style="color:#10b981;font-weight:600">已配置 GITHUB_TOKEN（5000次/小时）</span>'
        : '<span style="color:#f59e0b;font-weight:600">未配置 GITHUB_TOKEN（匿名 60次/小时，建议在 .env 中设置）</span>';
    }
  } catch (err) {
    handleUnauthorized(err);
    showToast('danger', err.message);
  }
}

// ==================== 1. 左侧目录分支树（支持行内新建、行内重命名、排序与保护删除） ====================
function renderInlineInputRow({ placeholder, initial = '', branchPrefix = '' }) {
  return `
    <div class="inline-editor-row" id="activeInlineEditor">
      ${branchPrefix ? `<span class="tree-branch num-font">${branchPrefix}</span>` : ''}
      <input id="activeInlineInput" type="text" class="inline-tree-input" placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(initial)}" />
      <button type="button" id="activeInlineSave" class="inline-act-ok" title="保存">${iconSvg('check', 'w-3.5 h-3.5')}</button>
      <button type="button" id="activeInlineCancel" class="inline-act-cancel" title="取消">${iconSvg('close', 'w-3.5 h-3.5')}</button>
    </div>
  `;
}

async function commitInlineTreeAction() {
  if (!treeInlineState) return;
  const inputEl = document.getElementById('activeInlineInput');
  const name = (inputEl?.value || '').trim();
  if (!name) {
    showToast('danger', '目录名称不能为空');
    inputEl?.focus();
    return;
  }

  const st = treeInlineState;
  try {
    if (st.mode === 'add-cat') {
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      showToast('success', '一级目录已添加');
    } else if (st.mode === 'add-sub') {
      await apiRequest('/api/admin/subgroups', {
        method: 'POST',
        body: JSON.stringify({ category_id: st.categoryId, name }),
      });
      showToast('success', '二级目录已添加');
    } else if (st.mode === 'rename-cat') {
      if (name !== st.initial) {
        await apiRequest(`/api/admin/categories/${st.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name }),
        });
        showToast('success', '一级目录已重命名');
      }
    } else if (st.mode === 'rename-sub') {
      if (name !== st.initial) {
        await apiRequest(`/api/admin/subgroups/${st.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name }),
        });
        showToast('success', '二级目录已重命名');
      }
    }
    treeInlineState = null;
    await loadOverview();
  } catch (err) {
    showToast('danger', err.message);
    inputEl?.focus();
  }
}

function renderDirectoryTreeSidebar() {
  const treeRoot = document.getElementById('dirTreeSidebar');
  if (!treeRoot) return;

  const totalLinks = adminLinks.length;
  const isAllActive = activeFilter.type === 'all';

  let html = `
    <div class="tree-node-row ${isAllActive ? 'active' : ''}" data-filter-type="all">
      <div class="flex items-center gap-2 min-w-0">
        ${iconSvg('folderTree', 'w-4 h-4 shrink-0')}
        <span class="truncate font-semibold">全部书签</span>
      </div>
      <span class="tree-badge num-font">${totalLinks}</span>
    </div>
    <div class="tree-divider"></div>
  `;

  if (!categoryTree.length && treeInlineState?.mode !== 'add-cat') {
    html += `<div class="text-xs opacity-60 py-3 text-center">暂无目录，点击上方「+ 一级目录」新建</div>`;
  } else {
    html += categoryTree.map((cat, catIdx) => {
      const catLinks = adminLinks.filter((l) => l.category_id === cat.id || l.category === cat.name);
      const isCatActive = activeFilter.type === 'category' && activeFilter.categoryId === cat.id;
      const isRenamingCat = treeInlineState?.mode === 'rename-cat' && treeInlineState.id === cat.id;
      const isAddingSub = treeInlineState?.mode === 'add-sub' && treeInlineState.categoryId === cat.id;
      const subs = cat.subgroups || [];

      const catHeaderHtml = isRenamingCat
        ? renderInlineInputRow({ placeholder: '输入新的一级目录名...', initial: cat.name })
        : `
          <div class="tree-node-row tree-cat-row ${isCatActive ? 'active' : ''}"
               data-filter-type="category" data-cat-id="${escapeHtml(cat.id)}">
            <div class="flex items-center gap-1.5 min-w-0 flex-1">
              ${iconSvg('folderOpen', 'w-4 h-4 shrink-0')}
              <span class="truncate font-semibold">${escapeHtml(cat.name)}</span>
              <span class="tree-badge num-font">${catLinks.length}</span>
            </div>
            <div class="tree-actions">
              <button type="button" class="tree-icon-btn act-add-sub" data-cat-id="${escapeHtml(cat.id)}" title="新增二级目录">${iconSvg('plus', 'w-3.5 h-3.5')}</button>
              <button type="button" class="tree-icon-btn act-move-cat" data-idx="${catIdx}" data-dir="-1" ${catIdx === 0 ? 'disabled' : ''} title="上移">${iconSvg('arrowUp', 'w-3 h-3')}</button>
              <button type="button" class="tree-icon-btn act-move-cat" data-idx="${catIdx}" data-dir="1" ${catIdx === categoryTree.length - 1 ? 'disabled' : ''} title="下移">${iconSvg('arrowDown', 'w-3 h-3')}</button>
              <button type="button" class="tree-icon-btn act-rename-cat" data-id="${escapeHtml(cat.id)}" data-name="${escapeHtml(cat.name)}" title="重命名">${iconSvg('edit', 'w-3 h-3')}</button>
              <button type="button" class="tree-icon-btn danger act-del-cat" data-id="${escapeHtml(cat.id)}" data-name="${escapeHtml(cat.name)}" data-count="${catLinks.length}" title="删除一级目录">${iconSvg('minus', 'w-3.5 h-3.5')}</button>
            </div>
          </div>
        `;

      const subsHtml = subs.map((sub, subIdx) => {
        const isDefault = sub.name === '默认分组';
        const isLast = subIdx === subs.length - 1 && !isAddingSub;
        const subLinks = catLinks.filter((l) => l.subgroup_id === sub.id || l.sub_group === sub.name);
        const isSubActive = activeFilter.type === 'subgroup' && activeFilter.subgroupId === sub.id;
        const isRenamingSub = treeInlineState?.mode === 'rename-sub' && treeInlineState.id === sub.id;

        if (isRenamingSub) {
          return renderInlineInputRow({
            placeholder: '输入新的二级目录名...',
            initial: sub.name,
            branchPrefix: isLast ? '└─' : '├─',
          });
        }

        return `
          <div class="tree-node-row tree-sub-row ${isSubActive ? 'active' : ''}"
               data-filter-type="subgroup"
               data-cat-id="${escapeHtml(cat.id)}"
               data-sub-id="${escapeHtml(sub.id)}">
            <div class="flex items-center gap-1.5 min-w-0 flex-1">
              <span class="tree-branch num-font">${isLast ? '└─' : '├─'}</span>
              <span class="truncate">${escapeHtml(sub.name)}</span>
              <span class="tree-badge num-font">${subLinks.length}</span>
            </div>
            <div class="tree-actions">
              <button type="button" class="tree-icon-btn act-move-sub" data-cat-id="${escapeHtml(cat.id)}" data-idx="${subIdx}" data-dir="-1" ${subIdx === 0 ? 'disabled' : ''} title="上移">${iconSvg('arrowUp', 'w-3 h-3')}</button>
              <button type="button" class="tree-icon-btn act-move-sub" data-cat-id="${escapeHtml(cat.id)}" data-idx="${subIdx}" data-dir="1" ${subIdx === subs.length - 1 ? 'disabled' : ''} title="下移">${iconSvg('arrowDown', 'w-3 h-3')}</button>
              ${!isDefault ? `
                <button type="button" class="tree-icon-btn act-rename-sub" data-id="${escapeHtml(sub.id)}" data-name="${escapeHtml(sub.name)}" title="重命名">${iconSvg('edit', 'w-3 h-3')}</button>
                <button type="button" class="tree-icon-btn danger act-del-sub" data-id="${escapeHtml(sub.id)}" data-name="${escapeHtml(sub.name)}" data-count="${subLinks.length}" title="删除二级目录">${iconSvg('minus', 'w-3.5 h-3.5')}</button>
              ` : ''}
            </div>
          </div>
        `;
      }).join('');

      const addSubRowHtml = isAddingSub
        ? renderInlineInputRow({ placeholder: '输入二级目录名，回车保存', branchPrefix: '└─' })
        : '';

      return `
        <div class="tree-group">
          ${catHeaderHtml}
          <div class="tree-children">
            ${subsHtml}
            ${addSubRowHtml}
          </div>
        </div>
      `;
    }).join('');
  }

  // 点击顶部「+ 一级目录」后，直接在分支树底部显示一行输入框
  if (treeInlineState?.mode === 'add-cat') {
    html += renderInlineInputRow({ placeholder: '输入一级目录名，回车保存' });
  }

  treeRoot.innerHTML = html;

  // 自动聚焦行内输入框（支持移动端直接弹出键盘）
  const activeInput = document.getElementById('activeInlineInput');
  if (activeInput) {
    activeInput.focus();
    activeInput.select();
    activeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitInlineTreeAction();
      } else if (e.key === 'Escape') {
        treeInlineState = null;
        renderDirectoryTreeSidebar();
      }
    });
    document.getElementById('activeInlineSave')?.addEventListener('click', (e) => {
      e.stopPropagation();
      commitInlineTreeAction();
    });
    document.getElementById('activeInlineCancel')?.addEventListener('click', (e) => {
      e.stopPropagation();
      treeInlineState = null;
      renderDirectoryTreeSidebar();
    });
  }

  // 点击节点筛选右侧书签
  treeRoot.querySelectorAll('.tree-node-row').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.tree-actions')) return;
      const type = row.dataset.filterType;
      if (type === 'all') {
        activeFilter = { type: 'all', categoryId: '', subgroupId: '' };
      } else if (type === 'category') {
        activeFilter = { type: 'category', categoryId: row.dataset.catId, subgroupId: '' };
      } else if (type === 'subgroup') {
        activeFilter = { type: 'subgroup', categoryId: row.dataset.catId, subgroupId: row.dataset.subId };
      }
      renderDirectoryTreeSidebar();
      renderLinksTable();
    });
  });

  // 新增二级目录（直接在该一级目录下方显示一行输入框并聚焦）
  treeRoot.querySelectorAll('.act-add-sub').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      treeInlineState = { mode: 'add-sub', categoryId: btn.dataset.catId };
      renderDirectoryTreeSidebar();
    });
  });

  // 原地重命名一级/二级目录
  treeRoot.querySelectorAll('.act-rename-cat').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      treeInlineState = { mode: 'rename-cat', id: btn.dataset.id, initial: btn.dataset.name };
      renderDirectoryTreeSidebar();
    });
  });

  treeRoot.querySelectorAll('.act-rename-sub').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      treeInlineState = { mode: 'rename-sub', id: btn.dataset.id, initial: btn.dataset.name };
      renderDirectoryTreeSidebar();
    });
  });

  // 上下排序一级目录
  treeRoot.querySelectorAll('.act-move-cat').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.idx, 10);
      const dir = parseInt(btn.dataset.dir, 10);
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= categoryTree.length) return;
      const ids = categoryTree.map((c) => c.id);
      [ids[idx], ids[targetIdx]] = [ids[targetIdx], ids[idx]];
      try {
        await apiRequest('/api/admin/categories/reorder', {
          method: 'POST',
          body: JSON.stringify({ ids }),
        });
        loadOverview();
      } catch (err) {
        showToast('danger', err.message);
      }
    });
  });

  // 上下排序二级目录
  treeRoot.querySelectorAll('.act-move-sub').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const cat = categoryTree.find((c) => c.id === btn.dataset.catId);
      if (!cat) return;
      const subs = cat.subgroups || [];
      const idx = parseInt(btn.dataset.idx, 10);
      const dir = parseInt(btn.dataset.dir, 10);
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= subs.length) return;
      const ids = subs.map((s) => s.id);
      [ids[idx], ids[targetIdx]] = [ids[targetIdx], ids[idx]];
      try {
        await apiRequest('/api/admin/subgroups/reorder', {
          method: 'POST',
          body: JSON.stringify({ ids }),
        });
        loadOverview();
      } catch (err) {
        showToast('danger', err.message);
      }
    });
  });

  // 删除一级目录（内嵌确认框；若有内容，即使点击确认也严格拦截无法删除）
  treeRoot.querySelectorAll('.act-del-cat').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const count = parseInt(btn.dataset.count || '0', 10);
      const name = btn.dataset.name;
      const id = btn.dataset.id;

      openConfirmModal({
        title: '删除一级目录',
        message: `确认要删除一级目录「${name}」吗？`,
        warning: count > 0 ? `该目录下仍有 ${count} 条书签。受保护策略限制，包含内容的目录即使点击确认也无法删除，请先移出或删除书签。` : '',
        onConfirm: async () => {
          if (count > 0) {
            showToast('danger', `无法删除：一级目录「${name}」下仍有 ${count} 条书签`);
            closeConfirmModal();
            return;
          }
          try {
            await apiRequest(`/api/admin/categories/${id}`, { method: 'DELETE' });
            showToast('success', '一级目录已删除');
            closeConfirmModal();
            loadOverview();
          } catch (err) {
            showToast('danger', err.message);
            closeConfirmModal();
          }
        },
      });
    });
  });

  // 删除二级目录（内嵌确认框；若有内容，即使点击确认也严格拦截无法删除）
  treeRoot.querySelectorAll('.act-del-sub').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const count = parseInt(btn.dataset.count || '0', 10);
      const name = btn.dataset.name;
      const id = btn.dataset.id;

      openConfirmModal({
        title: '删除二级目录',
        message: `确认要删除二级目录「${name}」吗？`,
        warning: count > 0 ? `该二级目录下仍有 ${count} 条书签。受保护策略限制，包含内容的目录即使点击确认也无法删除，请先移出或删除书签。` : '',
        onConfirm: async () => {
          if (count > 0) {
            showToast('danger', `无法删除：二级目录「${name}」下仍有 ${count} 条书签`);
            closeConfirmModal();
            return;
          }
          try {
            await apiRequest(`/api/admin/subgroups/${id}`, { method: 'DELETE' });
            showToast('success', '二级目录已删除');
            closeConfirmModal();
            loadOverview();
          } catch (err) {
            showToast('danger', err.message);
            closeConfirmModal();
          }
        },
      });
    });
  });
}

// ==================== 2. 右侧链接列表子项视图 ====================
function getFilteredLinks() {
  return adminLinks.filter((item) => {
    if (activeFilter.type === 'category') {
      const cat = categoryTree.find((c) => c.id === activeFilter.categoryId);
      const matchCat = item.category_id === activeFilter.categoryId || (cat && item.category === cat.name);
      if (!matchCat) return false;
    } else if (activeFilter.type === 'subgroup') {
      const cat = categoryTree.find((c) => c.id === activeFilter.categoryId);
      const sub = cat?.subgroups?.find((s) => s.id === activeFilter.subgroupId);
      const matchSub = item.subgroup_id === activeFilter.subgroupId || (cat && sub && item.category === cat.name && item.sub_group === sub.name);
      if (!matchSub) return false;
    }

    if (linkKeyword) {
      const kw = linkKeyword.toLowerCase();
      const hit =
        (item.title || '').toLowerCase().includes(kw) ||
        (item.url || '').toLowerCase().includes(kw) ||
        (item.description || '').toLowerCase().includes(kw);
      if (!hit) return false;
    }
    return true;
  });
}

function renderLinksTable() {
  const tbody = document.getElementById('adminLinksBody');
  const scopeLabel = document.getElementById('currentScopeLabel');
  if (!tbody) return;

  if (scopeLabel) {
    if (activeFilter.type === 'all') {
      scopeLabel.textContent = '全部书签';
    } else if (activeFilter.type === 'category') {
      const cat = categoryTree.find((c) => c.id === activeFilter.categoryId);
      scopeLabel.textContent = cat ? cat.name : '全部书签';
    } else if (activeFilter.type === 'subgroup') {
      const cat = categoryTree.find((c) => c.id === activeFilter.categoryId);
      const sub = cat?.subgroups?.find((s) => s.id === activeFilter.subgroupId);
      scopeLabel.textContent = cat && sub ? `${cat.name} / ${sub.name}` : '全部书签';
    }
  }

  const list = getFilteredLinks();
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4 opacity-60">当前目录下暂无书签，点击右上角「+ 添加书签」快速创建</td></tr>';
    return;
  }

  tbody.innerHTML = list.map((item) => `
    <tr data-id="${escapeHtml(item.id)}" draggable="true">
      <td class="cursor-grab opacity-60" title="拖拽调整顺序">${iconSvg('grip', 'w-4 h-4')}</td>
      <td class="font-semibold whitespace-nowrap">${escapeHtml(item.title)}</td>
      <td class="whitespace-nowrap">
        <span class="path-pill">
          <span>${escapeHtml(item.category || '常用站点')}</span>
          <span class="opacity-45">/</span>
          <span class="opacity-85">${escapeHtml(item.sub_group || '默认分组')}</span>
        </span>
      </td>
      <td class="truncate num-font text-xs opacity-75" style="max-width:210px">
        <a href="${escapeHtml(item.url)}" target="_blank">${escapeHtml(item.url)}</a>
      </td>
      <td class="text-center">
        <input type="checkbox" class="vis-toggle cursor-pointer" data-id="${escapeHtml(item.id)}" ${item.is_public === 1 ? 'checked' : ''} />
      </td>
      <td class="text-right whitespace-nowrap">
        <button class="edit-btn btn-soft mr-1" style="padding:5px 9px" data-id="${escapeHtml(item.id)}" title="编辑">${iconSvg('edit', 'w-3.5 h-3.5')}</button>
        <button class="del-btn btn-danger-soft" data-id="${escapeHtml(item.id)}" data-title="${escapeHtml(item.title)}" title="删除">${iconSvg('trash', 'w-3.5 h-3.5')}</button>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('.vis-toggle').forEach((cb) => {
    cb.addEventListener('change', async (e) => {
      try {
        await apiRequest(`/api/admin/links/${e.target.dataset.id}/visibility`, {
          method: 'POST',
          body: JSON.stringify({ is_public: e.target.checked }),
        });
        const target = adminLinks.find((x) => x.id === e.target.dataset.id);
        if (target) target.is_public = e.target.checked ? 1 : 0;
        showToast('success', '可见性已更新');
      } catch (err) {
        showToast('danger', err.message);
        loadOverview();
      }
    });
  });

  tbody.querySelectorAll('.edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => openLinkModal(btn.dataset.id));
  });

  tbody.querySelectorAll('.del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal({
        title: '删除书签',
        message: `确认要删除书签「${btn.dataset.title}」吗？`,
        onConfirm: async () => {
          try {
            await apiRequest(`/api/admin/links/${btn.dataset.id}`, { method: 'DELETE' });
            showToast('success', '书签已删除');
            closeConfirmModal();
            loadOverview();
          } catch (err) {
            showToast('danger', err.message);
            closeConfirmModal();
          }
        },
      });
    });
  });
}

// ==================== 3. 添加/编辑书签弹窗（级联下拉 + 行内新建目录） ====================
function populateCategorySelects(selectedCatId = '', selectedSubId = '') {
  const catSel = document.getElementById('linkCategorySelect');
  const subSel = document.getElementById('linkSubgroupSelect');
  if (!catSel || !subSel) return;

  catSel.innerHTML = categoryTree
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
    .join('');

  if (selectedCatId && categoryTree.some((c) => c.id === selectedCatId)) {
    catSel.value = selectedCatId;
  }

  const renderSubOptions = (targetSubId = '') => {
    const curCat = categoryTree.find((c) => c.id === catSel.value);
    const subs = curCat?.subgroups || [];
    subSel.innerHTML = subs
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
      .join('');
    if (targetSubId && subs.some((s) => s.id === targetSubId)) {
      subSel.value = targetSubId;
    }
  };

  renderSubOptions(selectedSubId);
  catSel.onchange = () => renderSubOptions('');
}

function hideModalInlineBoxes() {
  document.getElementById('modalInlineCatBox')?.classList.add('hidden');
  document.getElementById('modalInlineSubBox')?.classList.add('hidden');
}

function openLinkModal(id = null) {
  editingLinkId = id;
  hideModalInlineBoxes();
  const modal = document.getElementById('linkModal');
  const titleEl = document.getElementById('modalTitle');
  const form = document.getElementById('linkForm');
  form.reset();

  if (id) {
    const item = adminLinks.find((x) => x.id === id);
    if (!item) return;
    titleEl.textContent = '编辑导航书签';
    document.getElementById('linkTitle').value = item.title;
    document.getElementById('linkUrl').value = item.url;
    document.getElementById('linkIcon').value = item.icon || '';
    document.getElementById('linkDesc').value = item.description || '';
    document.getElementById('linkPublic').checked = item.is_public === 1;

    const matchedCat = categoryTree.find((c) => c.id === item.category_id || c.name === item.category);
    const matchedSub = matchedCat?.subgroups?.find((s) => s.id === item.subgroup_id || s.name === item.sub_group);
    populateCategorySelects(matchedCat?.id || '', matchedSub?.id || '');
  } else {
    titleEl.textContent = '添加导航书签';
    document.getElementById('linkPublic').checked = true;
    populateCategorySelects(activeFilter.categoryId || '', activeFilter.subgroupId || '');
  }

  modal.classList.remove('hidden');
}

function closeLinkModal() {
  hideModalInlineBoxes();
  document.getElementById('linkModal').classList.add('hidden');
}

function renderBgGallery(list) {
  const el = document.getElementById('uploadsGallery');
  if (!el) return;
  if (!list.length) {
    el.innerHTML = '<div class="text-xs opacity-60">暂无已上传的背景图</div>';
    return;
  }
  el.innerHTML = list.slice(0, 10).map((u) => `
    <div class="relative rounded-lg overflow-hidden" style="height:52px;border:1px solid var(--border-color)">
      <img src="${escapeHtml(u.url)}" alt="${escapeHtml(u.name)}" class="w-full h-full object-cover cursor-pointer use-bg-img" data-url="${escapeHtml(u.url)}" title="点击设为背景图" />
      <button type="button" class="del-upload-btn absolute flex items-center justify-center rounded-full" style="top:3px;right:3px;width:18px;height:18px;background:rgba(0,0,0,.65);color:#fff" data-name="${escapeHtml(u.name)}" title="删除">
        ${iconSvg('close', 'w-3 h-3')}
      </button>
    </div>
  `).join('');

  el.querySelectorAll('.use-bg-img').forEach((img) => {
    img.addEventListener('click', () => {
      document.getElementById('setBgUrl').value = img.dataset.url;
      document.getElementById('setBgUrl').dispatchEvent(new Event('input'));
      showToast('info', '已预览该背景图，记得点击保存');
    });
  });

  el.querySelectorAll('.del-upload-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal({
        title: '删除背景图',
        message: '确认要删除这张已上传的本地背景图吗？',
        onConfirm: async () => {
          try {
            await apiRequest(`/api/admin/uploads/backgrounds/${encodeURIComponent(btn.dataset.name)}`, { method: 'DELETE' });
            showToast('success', '背景图已删除');
            closeConfirmModal();
            loadOverview();
          } catch (err) {
            showToast('danger', err.message);
            closeConfirmModal();
          }
        },
      });
    });
  });
}

function initDragSort() {
  const tbody = document.getElementById('adminLinksBody');
  let dragged = null;

  tbody.addEventListener('dragstart', (e) => {
    dragged = e.target.closest('tr');
    if (!dragged) return;
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => dragged.classList.add('opacity-40'), 0);
  });

  tbody.addEventListener('dragover', (e) => {
    e.preventDefault();
    const target = e.target.closest('tr');
    if (target && target !== dragged && target.parentElement === tbody) {
      const rect = target.getBoundingClientRect();
      const after = (e.clientY - rect.top) / rect.height > 0.5;
      tbody.insertBefore(dragged, after ? target.nextSibling : target);
    }
  });

  tbody.addEventListener('dragend', async () => {
    if (!dragged) return;
    dragged.classList.remove('opacity-40');
    const visibleIds = Array.from(tbody.querySelectorAll('tr')).map((tr) => tr.dataset.id).filter(Boolean);
    if (visibleIds.length < 2) return;

    const fullIds = adminLinks.map((l) => l.id);
    const slots = visibleIds.map((id) => fullIds.indexOf(id)).sort((a, b) => a - b);
    slots.forEach((slotIdx, i) => {
      fullIds[slotIdx] = visibleIds[i];
    });

    try {
      await apiRequest('/api/admin/links/reorder', {
        method: 'POST',
        body: JSON.stringify({ ids: fullIds }),
      });
      showToast('success', '排序已保存');
      loadOverview();
    } catch (err) {
      showToast('danger', err.message);
    }
  });
}

function bindLivePreview() {
  const preview = () => {
    const bg_url = document.getElementById('setBgUrl').value;
    const bg_blur = document.getElementById('setBgBlur').value;
    const bg_overlay_opacity = document.getElementById('setBgOverlay').value;
    const card_opacity = document.getElementById('setCardOpacity').value;

    document.getElementById('valBgBlur').textContent = `${bg_blur}px`;
    document.getElementById('valBgOverlay').textContent = bg_overlay_opacity;
    document.getElementById('valCardOpacity').textContent = card_opacity;

    applyBackgroundSettings({ bg_url, bg_blur, bg_overlay_opacity, card_opacity });
  };

  ['setBgUrl', 'setBgBlur', 'setBgOverlay', 'setCardOpacity'].forEach((id) => {
    document.getElementById(id).addEventListener('input', preview);
    document.getElementById(id).addEventListener('change', preview);
  });
}

function initSectionTabs() {
  const tabs = document.querySelectorAll('.admin-tab-btn');
  const panes = document.querySelectorAll('.admin-tab-pane');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      tabs.forEach((t) => t.classList.toggle('active', t === tab));
      panes.forEach((p) => p.classList.toggle('hidden', p.id !== target));
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  if (!getToken()) {
    window.location.replace('/');
    return;
  }

  initThemeSystem();
  renderNavbar(document.getElementById('navbarRoot'), {
    title: '管理后台',
    showHome: true,
    onLogout: () => {
      clearToken();
      window.location.replace('/');
    },
  });

  initSectionTabs();
  initDragSort();
  bindLivePreview();
  loadOverview();

  // 内嵌确认框按钮
  document.getElementById('confirmCancelBtn').addEventListener('click', closeConfirmModal);
  document.getElementById('confirmOkBtn').addEventListener('click', () => {
    if (typeof confirmOkHandler === 'function') confirmOkHandler();
  });

  // 左侧顶部「+ 一级目录」：直接在分支树底部展开行内输入框并聚焦
  document.getElementById('inlineAddCatBtn').addEventListener('click', () => {
    treeInlineState = { mode: 'add-cat' };
    renderDirectoryTreeSidebar();
  });

  document.getElementById('linkFilterInput')?.addEventListener('input', (e) => {
    linkKeyword = e.target.value.trim();
    renderLinksTable();
  });

  document.getElementById('addLinkBtn').addEventListener('click', () => openLinkModal(null));
  document.getElementById('closeModalBtn').addEventListener('click', closeLinkModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeLinkModal);

  // 书签弹窗内：行内新建一级目录
  const catBox = document.getElementById('modalInlineCatBox');
  const catInput = document.getElementById('modalInlineCatInput');
  document.getElementById('modalAddCatToggle').addEventListener('click', () => {
    document.getElementById('modalInlineSubBox').classList.add('hidden');
    catBox.classList.toggle('hidden');
    if (!catBox.classList.contains('hidden')) {
      catInput.value = '';
      catInput.focus();
    }
  });
  document.getElementById('modalInlineCatCancel').addEventListener('click', () => catBox.classList.add('hidden'));

  const submitModalInlineCat = async () => {
    const name = catInput.value.trim();
    if (!name) return showToast('danger', '一级目录名称不能为空');
    try {
      const res = await apiRequest('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      catBox.classList.add('hidden');
      showToast('success', '一级目录已创建');
      await loadOverview();
      populateCategorySelects(res.id, res.defaultSubgroupId || '');
    } catch (err) {
      showToast('danger', err.message);
    }
  };
  document.getElementById('modalInlineCatSave').addEventListener('click', submitModalInlineCat);
  catInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitModalInlineCat(); }
    if (e.key === 'Escape') catBox.classList.add('hidden');
  });

  // 书签弹窗内：行内新建二级目录
  const subBox = document.getElementById('modalInlineSubBox');
  const subInput = document.getElementById('modalInlineSubInput');
  document.getElementById('modalAddSubToggle').addEventListener('click', () => {
    catBox.classList.add('hidden');
    subBox.classList.toggle('hidden');
    if (!subBox.classList.contains('hidden')) {
      subInput.value = '';
      subInput.focus();
    }
  });
  document.getElementById('modalInlineSubCancel').addEventListener('click', () => subBox.classList.add('hidden'));

  const submitModalInlineSub = async () => {
    const catId = document.getElementById('linkCategorySelect').value;
    const name = subInput.value.trim();
    if (!catId || !name) return showToast('danger', '二级目录名称不能为空');
    try {
      const res = await apiRequest('/api/admin/subgroups', {
        method: 'POST',
        body: JSON.stringify({ category_id: catId, name }),
      });
      subBox.classList.add('hidden');
      showToast('success', '二级目录已创建');
      await loadOverview();
      populateCategorySelects(catId, res.id);
    } catch (err) {
      showToast('danger', err.message);
    }
  };
  document.getElementById('modalInlineSubSave').addEventListener('click', submitModalInlineSub);
  subInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitModalInlineSub(); }
    if (e.key === 'Escape') subBox.classList.add('hidden');
  });

  // 上传背景图
  const bgFileInput = document.getElementById('bgFileInput');
  document.getElementById('uploadBgBtn').addEventListener('click', () => bgFileInput.click());
  bgFileInput.addEventListener('change', async () => {
    const file = bgFileInput.files?.[0];
    if (!file) return;
    try {
      showToast('info', '正在上传背景图...');
      const url = await uploadImageFile(file, 'background');
      document.getElementById('setBgUrl').value = url;
      document.getElementById('setBgUrl').dispatchEvent(new Event('input'));
      showToast('success', '背景图上传成功，记得点击保存');
      loadOverview();
    } catch (err) {
      showToast('danger', err.message);
    } finally {
      bgFileInput.value = '';
    }
  });

  // 上传图标
  const iconFileInput = document.getElementById('iconFileInput');
  document.getElementById('uploadIconBtn').addEventListener('click', () => iconFileInput.click());
  iconFileInput.addEventListener('change', async () => {
    const file = iconFileInput.files?.[0];
    if (!file) return;
    try {
      const url = await uploadImageFile(file, 'icon');
      document.getElementById('linkIcon').value = url;
      showToast('success', '图标上传成功');
    } catch (err) {
      showToast('danger', err.message);
    } finally {
      iconFileInput.value = '';
    }
  });

  // 保存书签
  document.getElementById('linkForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      title: document.getElementById('linkTitle').value.trim(),
      url: document.getElementById('linkUrl').value.trim(),
      icon: document.getElementById('linkIcon').value.trim(),
      category_id: document.getElementById('linkCategorySelect').value,
      subgroup_id: document.getElementById('linkSubgroupSelect').value,
      description: document.getElementById('linkDesc').value.trim(),
      is_public: document.getElementById('linkPublic').checked,
    };

    try {
      await apiRequest(editingLinkId ? `/api/admin/links/${editingLinkId}` : '/api/admin/links', {
        method: editingLinkId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      showToast('success', '保存成功');
      closeLinkModal();
      loadOverview();
    } catch (err) {
      showToast('danger', err.message);
    }
  });

  // 保存全局设置
  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      site_title: document.getElementById('setSiteTitle').value.trim(),
      bg_url: document.getElementById('setBgUrl').value.trim(),
      bg_blur: document.getElementById('setBgBlur').value,
      bg_overlay_opacity: document.getElementById('setBgOverlay').value,
      card_opacity: document.getElementById('setCardOpacity').value,
      layout_mode: document.getElementById('setLayoutMode').value,
      github_username: document.getElementById('setGhUser').value.trim(),
      github_public: document.getElementById('setGhPublic').checked,
      github_limit: document.getElementById('setGhLimit').value,
    };

    try {
      await apiRequest('/api/admin/settings', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('success', '全局设置已保存');
    } catch (err) {
      showToast('danger', err.message);
    }
  });
});
