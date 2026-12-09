const API = (window.VALELOVE_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const $ = (id) => document.getElementById(id);
let adminKey = '';
let dashboard = null;
let deferredInstallPrompt = null;
let dashboardPoll = null;
let seenNotificationIds = new Set(JSON.parse(localStorage.getItem('valeloveSeenNotifications') || '[]'));

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (options.admin) headers['x-admin-key'] = adminKey;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a ação.');
  return data;
}
function toast(message) {
  const el = $('toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2800);
}
function escapeHtml(value='') {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function moneyDate(value) {
  return new Date(value).toLocaleDateString('pt-BR');
}
async function loadStore() {
  try {
    const data = await api('/api/store');
    $('points').textContent = data.user.points;
    $('rewards').innerHTML = data.rewards.length ? data.rewards.map(r => `
      <article class="reward-card">
        <div class="reward-emoji">${escapeHtml(r.emoji)}</div>
        <h3>${escapeHtml(r.name)}</h3><p>${escapeHtml(r.description)}</p>
        <div class="reward-bottom"><span class="price">${r.price} pontos</span>
        <button class="buy-button" data-buy="${r.id}" ${data.user.points < r.price ? 'disabled' : ''}>Resgatar</button></div>
      </article>`).join('') : '<div class="empty-state">Ainda não há vales na lojinha. ♡</div>';
    document.querySelectorAll('[data-buy]').forEach(button => button.addEventListener('click', () => redeem(button.dataset.buy)));
    await loadWallet();
  } catch (error) {
    $('rewards').innerHTML = `<div class="empty-state">Não consegui conectar à API.<br>Confira se o backend está ligado.<br><small>${escapeHtml(error.message)}</small></div>`;
    $('points').textContent = '—';
  }
}
async function loadWallet() {
  const wallet = await api('/api/wallet');
  $('walletCount').textContent = wallet.filter(v => v.status === 'disponivel').length;
  $('wallet').innerHTML = wallet.length ? wallet.map(v => `
    <article class="voucher">
      <div class="voucher-icon">${escapeHtml(v.emoji)}</div>
      <div class="voucher-info"><h3>${escapeHtml(v.name)}</h3><p>${escapeHtml(v.description)}</p>
      <span class="status ${v.status === 'utilizado' ? 'used' : ''}">${v.status === 'utilizado' ? '✓ JÁ UTILIZADO' : '♡ PRONTINHO PARA USAR'}</span></div>
    </article>`).join('') : '<div class="empty-state">Sua carteira ainda está vazia.<br>Escolha um mimo na loja! ♡</div>';
}
async function redeem(id) {
  if (!confirm('Quer trocar seus pontos por este vale? ♡')) return;
  try {
    await api(`/api/rewards/${id}/redeem`, { method: 'POST' });
    toast('Seu vale foi guardado na carteira! 💗');
    await loadStore();
  } catch (error) { toast(error.message); }
}
document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', async () => {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
  $('shopView').hidden = tab.dataset.view !== 'shop';
  $('walletView').hidden = tab.dataset.view !== 'wallet';
  if (tab.dataset.view === 'wallet') await loadWallet().catch(e => toast(e.message));
}));
$('adminOpen').addEventListener('click', () => {
  $('adminDialog').showModal();
  $('adminLogin').hidden = Boolean(adminKey);
  $('adminPanel').hidden = !adminKey;
  if (adminKey) {
    loadDashboard().catch(e => { adminKey=''; $('adminLogin').hidden=false; $('adminPanel').hidden=true; toast(e.message); });
    startNotificationPolling();
  }
});
$('adminLoginButton').addEventListener('click', async () => {
  adminKey = $('adminKey').value.trim();
  try {
    await loadDashboard();
    $('adminLogin').hidden = true; $('adminPanel').hidden = false;
    startNotificationPolling();
    toast('Acesso liberado ♡');
  } catch (error) { adminKey=''; toast(error.message); }
});
$('adminLogout').addEventListener('click', () => {
  adminKey=''; dashboard=null; $('adminKey').value='';
  clearInterval(dashboardPoll);
  dashboardPoll = null;
  $('adminLogin').hidden=false; $('adminPanel').hidden=true;
});
function startNotificationPolling() {
  if (dashboardPoll) clearInterval(dashboardPoll);
  dashboardPoll = setInterval(() => {
    if (adminKey && !$('adminDialog').open) {
      clearInterval(dashboardPoll);
      dashboardPoll = null;
      return;
    }
    loadDashboard().catch(() => {});
  }, 15000);
}
async function loadDashboard() {
  dashboard = await api('/api/admin/dashboard', { admin: true });
  $('adminPoints').textContent = `${dashboard.user.points} pontos`;
  const unread = dashboard.notifications.filter(notification => !notification.read);
  const unreadCount = $('notificationCount');
  unreadCount.hidden = unread.length === 0;
  unreadCount.textContent = unread.length;
  for (const notification of unread) {
    if (seenNotificationIds.has(notification.id)) continue;
    seenNotificationIds.add(notification.id);
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(notification.title, {
        body: notification.message,
        icon: './icons/icon-192.png',
        tag: notification.id
      });
    }
  }
  localStorage.setItem('valeloveSeenNotifications', JSON.stringify([...seenNotificationIds].slice(-100)));
  $('adminNotifications').innerHTML = dashboard.notifications.length ? dashboard.notifications.slice(0,8).map(n => `
    <div class="admin-item"><div><strong>${escapeHtml(n.title)}</strong><small>${escapeHtml(n.message)} · ${moneyDate(n.createdAt)}</small></div><span>${n.read ? '✓' : '●'}</span></div>`).join('') : '<div class="empty-admin">Nenhuma notificação por enquanto.</div>';
  $('adminWallet').innerHTML = dashboard.wallet.length ? dashboard.wallet.map(v => `
    <div class="admin-item"><div><strong>${escapeHtml(v.emoji)} ${escapeHtml(v.name)}</strong><small>${v.status === 'utilizado' ? 'Utilizado' : 'Aguardando momento especial'}</small></div>
    ${v.status === 'disponivel' ? `<button data-use="${v.id}">Marcar usado</button>` : '<small>Concluído</small>'}</div>`).join('') : '<div class="empty-admin">Nenhum vale resgatado ainda.</div>';
  document.querySelectorAll('[data-use]').forEach(b => b.addEventListener('click', async () => {
    try { await api(`/api/admin/wallet/${b.dataset.use}/use`, { method:'PATCH', admin:true }); toast('Vale marcado como utilizado.'); await loadDashboard(); await loadWallet(); }
    catch(e){toast(e.message);}
  }));
  $('adminRewards').innerHTML = dashboard.rewards.map(r => `
    <div class="admin-item"><div><strong>${escapeHtml(r.emoji)} ${escapeHtml(r.name)}</strong><small>${r.price} pontos · ${r.active ? 'Ativo' : 'Oculto'}</small></div><button data-toggle="${r.id}">${r.active ? 'Ocultar' : 'Ativar'}</button></div>`).join('') || '<div class="empty-admin">Nenhum vale cadastrado.</div>';
  document.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', async () => {
    try { await api(`/api/admin/rewards/${b.dataset.toggle}`, {method:'PATCH',admin:true}); await loadDashboard(); await loadStore(); }
    catch(e){toast(e.message);}
  }));
}
$('addPoints').addEventListener('click', async () => {
  const points = Number($('pointAmount').value);
  const reason = $('pointReason').value.trim();
  try {
    await api('/api/admin/user', {method:'PATCH',admin:true,body:JSON.stringify({points,reason})});
    $('pointAmount').value=''; $('pointReason').value='';
    toast('Pontuação atualizada!'); await loadDashboard(); await loadStore();
  } catch(e){toast(e.message);}
});
$('createReward').addEventListener('click', async () => {
  const body = {
    name:$('rewardName').value.trim(), description:$('rewardDescription').value.trim(),
    price:Number($('rewardPrice').value), emoji:$('rewardEmoji').value.trim() || '💝'
  };
  try {
    await api('/api/admin/rewards', {method:'POST',admin:true,body:JSON.stringify(body)});
    ['rewardName','rewardDescription','rewardPrice'].forEach(id => $(id).value='');
    toast('Novo vale adicionado!'); await loadDashboard(); await loadStore();
  } catch(e){toast(e.message);}
});
$('readNotifications').addEventListener('click', async () => {
  try { await api('/api/admin/notifications/read',{method:'PATCH',admin:true}); await loadDashboard(); toast('Notificações marcadas como lidas.'); }
  catch(e){toast(e.message);}
});
$('enableNotifications').addEventListener('click', async () => {
  if (!('Notification' in window)) {
    toast('Este navegador não suporta notificações.');
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    toast(permission === 'granted' ? 'Alertas ativados! ♡' : 'Permissão de alertas não concedida.');
  } catch (error) {
    toast(error.message);
  }
});
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault(); deferredInstallPrompt = event; $('installButton').hidden = false;
});
$('installButton').addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt(); await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null; $('installButton').hidden = true;
});
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.error));
loadStore();
