export function initThemeSystem() {
  // 固定使用单套暗夜通透玻璃样式，不再区分白天/夜间
}

export function applyBackgroundSettings({
  bg_url = '',
  bg_blur = 6,
  bg_overlay_opacity = 0.45,
  card_opacity = 0.40,
} = {}) {
  const root = document.documentElement;
  root.style.setProperty('--bg-blur', `${bg_blur}px`);
  root.style.setProperty('--bg-overlay-opacity', String(bg_overlay_opacity));
  root.style.setProperty('--card-opacity', String(card_opacity));

  const bgLayer = document.getElementById('customBgLayer');
  const bgOverlay = document.getElementById('customBgOverlay');
  if (!bgLayer || !bgOverlay) return;

  const cleanUrl = (bg_url || '').trim();
  if (cleanUrl) {
    bgLayer.style.backgroundImage = `url("${cleanUrl.replace(/"/g, '\"')}")`;
    bgLayer.classList.add('has-bg');
    bgOverlay.classList.add('has-bg');
    root.classList.add('has-custom-bg');
  } else {
    bgLayer.style.backgroundImage = 'none';
    bgLayer.classList.remove('has-bg');
    bgOverlay.classList.remove('has-bg');
    root.classList.remove('has-custom-bg');
  }
}
