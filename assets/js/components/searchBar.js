import { iconSvg } from '../../vendor/icons.min.js?v=6';

const ENGINES = {
  google: { name: 'Google', icon: 'google', url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  bing: { name: 'Bing', icon: 'bing', url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  duckduckgo: { name: 'DuckDuckGo', icon: 'duckduckgo', url: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
};

const CHEVRON_SVG = '<svg class="engine-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';

export function renderSearchBar(container) {
  if (!container) return;

  let currentEngine = localStorage.getItem('portal_search_engine') || 'google';
  if (!ENGINES[currentEngine]) currentEngine = 'google';

  container.innerHTML = `
    <div class="search-wrap">
      <form id="portalSearchForm" class="search-bar">
        <div class="engine-picker">
          <button type="button" id="engineTrigger" class="engine-trigger" aria-expanded="false" aria-label="切换搜索引擎" title="点击切换搜索引擎">
            <span id="activeEngineIcon" class="shrink-0">${iconSvg(ENGINES[currentEngine].icon, 'w-5 h-5')}</span>
            ${CHEVRON_SVG}
          </button>
          <div id="engineMenu" class="engine-menu" role="menu">
            ${Object.entries(ENGINES).map(([key, eng]) => `
              <button type="button" data-engine="${key}" class="engine-option" role="menuitem">
                ${iconSvg(eng.icon, 'w-4 h-4')}
                <span>${eng.name}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <input id="portalSearchInput" type="text" autocomplete="off" placeholder="输入关键词，按回车搜索（按 / 快速聚焦）..." class="search-input" />

        <button type="submit" class="search-enter-btn" title="按回车搜索">
          ${iconSvg('enter', 'w-3.5 h-3.5')}
          <span class="num-font">Enter</span>
        </button>
      </form>
    </div>
  `;

  const trigger = container.querySelector('#engineTrigger');
  const menu = container.querySelector('#engineMenu');
  const options = container.querySelectorAll('.engine-option');
  const activeIcon = container.querySelector('#activeEngineIcon');
  const input = container.querySelector('#portalSearchInput');
  const form = container.querySelector('#portalSearchForm');

  function setMenuOpen(open) {
    menu.classList.toggle('open', open);
    trigger.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
  }

  function syncUI() {
    const eng = ENGINES[currentEngine];
    activeIcon.innerHTML = iconSvg(eng.icon, 'w-5 h-5');
    trigger.title = `当前：${eng.name}（点击切换）`;
    options.forEach((opt) => opt.classList.toggle('active', opt.dataset.engine === currentEngine));
  }

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(!menu.classList.contains('open'));
  });

  options.forEach((opt) => {
    opt.addEventListener('click', (e) => {
      e.stopPropagation();
      currentEngine = opt.dataset.engine;
      localStorage.setItem('portal_search_engine', currentEngine);
      syncUI();
      setMenuOpen(false);
      input.focus();
    });
  });

  document.addEventListener('click', () => setMenuOpen(false));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    window.open(ENGINES[currentEngine].url(q), '_blank', 'noopener,noreferrer');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setMenuOpen(false);
      return;
    }
    if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
      e.preventDefault();
      input.focus();
    }
  });

  syncUI();
}
