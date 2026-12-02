import { apiRequest, setToken, getToken } from '../core/api.js?v=6';
import { initThemeSystem } from '../core/theme.js?v=6';
import { showToast } from '../core/toast.js?v=6';
import { renderNavbar } from '../components/navbar.js?v=6';

document.addEventListener('DOMContentLoaded', async () => {
  initThemeSystem();
  renderNavbar(document.getElementById('navbarRoot'), { title: 'Personal Portal', showHome: true });

  if (getToken()) {
    try {
      const st = await apiRequest('/api/auth/status');
      if (st.authenticated) {
        window.location.replace('/admin');
        return;
      }
    } catch {}
  }

  const form = document.getElementById('loginForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    btn.disabled = true;
    btn.textContent = '登录中...';

    try {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setToken(res.token);
      window.location.replace('/admin');
    } catch (err) {
      showToast('danger', err.message);
      btn.disabled = false;
      btn.textContent = '进入控制面板';
    }
  });
});
