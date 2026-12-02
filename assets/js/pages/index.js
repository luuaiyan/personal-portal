import { apiRequest } from '../core/api.js?v=6';
import { initThemeSystem, applyBackgroundSettings } from '../core/theme.js?v=6';
import { renderNavbar } from '../components/navbar.js?v=6';
import { renderFloatingControls } from '../components/floatingControls.js?v=6';
import { renderSearchBar } from '../components/searchBar.js?v=6';
import { renderLinkGrid } from '../components/linkGrid.js?v=6';
import { renderGithubReleases } from '../components/githubReleases.js?v=6';

async function loadPortal() {
  try {
    const data = await apiRequest('/api/portal');

    document.title = data.settings.site_title || 'Personal Portal';
    applyBackgroundSettings(data.settings);

    renderNavbar(document.getElementById('navbarRoot'), {
      title: data.settings.site_title,
    });

    renderFloatingControls({
      isAdmin: data.isAdmin,
      showAdminEntry: true,
    });

    renderSearchBar(document.getElementById('searchRoot'));
    renderLinkGrid(document.getElementById('linksRoot'), data.links, data.settings.layout_mode, data.tree);

    const ghRoot = document.getElementById('githubRoot');
    if (data.settings.github_enabled) {
      renderGithubReleases(ghRoot, { isAdmin: data.isAdmin });
    } else {
      ghRoot.classList.add('hidden');
    }
  } catch (err) {
    renderFloatingControls({ isAdmin: false, showAdminEntry: false });
    document.getElementById('linksRoot').innerHTML = `<div class="glass-panel text-center text-sm" style="color:#ef4444">加载失败：${err.message}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initThemeSystem();
  loadPortal();
});
