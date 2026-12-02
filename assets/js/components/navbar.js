import { escapeHtml } from '../core/api.js?v=6';
import { iconSvg } from '../../vendor/icons.min.js?v=6';

export function renderNavbar(container, { title = 'Personal Portal', showHome = false, onLogout = null } = {}) {
  if (!container) return;

  container.innerHTML = `
    <nav class="portal-nav sticky top-0 z-30">
      <div class="portal-container flex items-center justify-between gap-3" style="height: 54px;">
        <a href="/" class="flex items-center gap-2.5 text-base min-w-0">
          <img src="/favicon.svg?v=6" alt="Logo" class="w-7 h-7 shrink-0" />
          <span class="brand-title truncate">${escapeHtml(title)}</span>
        </a>

        ${(showHome || onLogout) ? `
          <div class="flex items-center gap-2 shrink-0">
            ${showHome ? `<a href="/" class="btn-soft">${iconSvg('home', 'w-4 h-4')}<span>首页</span></a>` : ''}
            ${onLogout ? `<button id="navLogoutBtn" class="btn-primary">${iconSvg('logout', 'w-4 h-4')}<span>退出</span></button>` : ''}
          </div>
        ` : ''}
      </div>
    </nav>
  `;

  if (onLogout) {
    container.querySelector('#navLogoutBtn')?.addEventListener('click', onLogout);
  }
}
