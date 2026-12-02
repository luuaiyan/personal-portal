import { iconSvg } from '../../vendor/icons.min.js?v=6';

export function renderFloatingControls({ isAdmin = false, showAdminEntry = true } = {}) {
  document.getElementById('fabAdminBtn')?.remove();

  if (isAdmin && showAdminEntry) {
    const adminBtn = document.createElement('a');
    adminBtn.id = 'fabAdminBtn';
    adminBtn.href = '/admin';
    adminBtn.title = '管理后台';
    adminBtn.className = 'fab-admin';
    adminBtn.innerHTML = iconSvg('gear', 'w-4 h-4');
    document.body.appendChild(adminBtn);
  }
}
