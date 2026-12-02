import { apiRequest, escapeHtml } from '../core/api.js?v=6';
import { iconSvg } from '../../vendor/icons.min.js?v=6';

function formatRelativeTime(isoStr) {
  if (!isoStr) return '-';
  const date = new Date(isoStr);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)} 天前`;
  return date.toLocaleDateString('zh-CN');
}

export async function renderGithubReleases(container, { isAdmin = false, forceRefresh = false } = {}) {
  if (!container) return;

  container.classList.remove('hidden');
  container.innerHTML = `
    <section class="section-block">
      <div class="section-header">
        <h2 class="section-title">
          ${iconSvg('github', 'w-4 h-4')}
          <span>GitHub Star 项目更新</span>
        </h2>
        ${isAdmin ? `<button id="ghRefreshBtn" class="btn-soft">${iconSvg('refresh', 'w-3.5 h-3.5')}<span>刷新</span></button>` : ''}
      </div>
      <div class="glass-panel">
        <div id="ghReleaseBody" class="text-center text-xs opacity-60 py-4">正在拉取 Star 仓库的 Release 信息...</div>
      </div>
    </section>
  `;

  if (isAdmin) {
    container.querySelector('#ghRefreshBtn')?.addEventListener('click', () => {
      renderGithubReleases(container, { isAdmin, forceRefresh: true });
    });
  }

  const body = container.querySelector('#ghReleaseBody');

  try {
    const res = await apiRequest(`/api/github/releases${forceRefresh ? '?refresh=1' : ''}`);
    if (!res.enabled) {
      container.classList.add('hidden');
      return;
    }

    if (!res.items || !res.items.length) {
      body.textContent = '暂未检测到已发布 Release 的 Star 仓库';
      return;
    }

    body.className = 'gh-grid text-left';
    body.innerHTML = res.items.map((item) => {
      const exactTime = item.published_at ? new Date(item.published_at).toLocaleString('zh-CN') : '';
      return `
        <a href="${escapeHtml(item.release_url)}" target="_blank" rel="noopener noreferrer" class="gh-card">
          <div>
            <div class="flex items-center justify-between gap-2 mb-1">
              <span class="font-semibold text-xs truncate" title="${escapeHtml(item.full_name)}">${escapeHtml(item.full_name)}</span>
              <span class="gh-tag num-font">${escapeHtml(item.tag_name)}</span>
            </div>
            <p class="text-[11px] opacity-75 truncate">${escapeHtml(item.release_name || item.description || item.full_name)}</p>
          </div>
          <div class="flex items-center justify-between text-[11px] opacity-60 num-font">
            <span class="inline-flex items-center gap-1">${iconSvg('star', 'w-3 h-3')}${Number(item.stars).toLocaleString()}</span>
            <span class="inline-flex items-center gap-1" title="${escapeHtml(exactTime)}">${iconSvg('clock', 'w-3 h-3')}${formatRelativeTime(item.published_at)}</span>
          </div>
        </a>
      `;
    }).join('');
  } catch (err) {
    body.innerHTML = `<span style="color:#ef4444">${escapeHtml(err.message)}</span>`;
  }
}
