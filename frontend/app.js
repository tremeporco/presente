const API = (window.VALELOVE_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const $ = (id) => document.getElementById(id);
let adminKey = '';
let dashboard = null;
let deferredInstallPrompt = null;
let dashboardPoll = null;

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
    await loadPartnerNotifications();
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
  await showView(tab.dataset.view);
}));
async function showView(view) {
  const views = { shop: 'shopView', wallet: 'walletView', notifications: 'notificationsView' };
  const selectedView = views[view] ? view : 'shop';
  document.querySelectorAll('.tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.view === selectedView);
  });
  Object.entries(views).forEach(([name, id]) => {
    $(id).hidden = name !== selectedView;
  });
  if (selectedView === 'wallet') await loadWallet().catch(error => toast(error.message));
  if (selectedView === 'notifications') await loadPartnerNotifications();
}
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
async function loadPartnerNotifications() {
  try {
    const notifications = await api('/api/partner/notifications');
    const unreadCount = notifications.filter(notification => !notification.read).length;
    $('partnerNotificationCount').hidden = unreadCount === 0;
    $('partnerNotificationCount').textContent = unreadCount;
    $('partnerNotifications').innerHTML = notifications.length ? notifications.map(notification => `
      <div class="admin-item">
        <div><strong>${escapeHtml(notification.title)}</strong><small>${escapeHtml(notification.message)} · ${moneyDate(notification.createdAt)}</small></div>
        <span>${notification.read ? '✓' : '●'}</span>
      </div>`).join('') : '<div class="empty-admin">Nenhum aviso por enquanto. ♡</div>';
  } catch (error) {
    $('partnerNotifications').innerHTML = `<div class="empty-admin">${escapeHtml(error.message)}</div>`;
  }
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
function applicationServerKey(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
}
async function getPushRegistration() {
  if (!window.isSecureContext) throw new Error('Notificações push exigem HTTPS ou localhost.');
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Este navegador não oferece suporte a notificações push.');
  }
  await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  return navigator.serviceWorker.ready;
}
async function enablePushNotifications(recipient, admin = false) {
  try {
    if (!window.isSecureContext) throw new Error('Notificações push exigem HTTPS ou localhost.');
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      throw new Error('Este navegador não oferece suporte a notificações push.');
    }

    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      toast(permission === 'denied'
        ? 'Permissão bloqueada. Altere-a nas configurações do navegador.'
        : 'Permissão de notificações não concedida.');
      return;
    }

    const registration = await getPushRegistration();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const { publicKey } = await api('/api/push/vapid-public-key');
      if (!publicKey) throw new Error('A chave pública VAPID não está configurada no servidor.');
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(publicKey)
      });
    }

    await api('/api/push/subscriptions', {
      method: 'POST',
      admin,
      body: JSON.stringify({ recipient, subscription: subscription.toJSON() })
    });
    const recipientName = recipient === 'ADMIN' ? 'administrador' : 'namorada';
    toast(`Push do ValeLove ativado para ${recipientName} neste dispositivo. ♡`);
  } catch (error) {
    toast(error.message);
  }
}
async function disablePushNotifications(recipient, admin = false) {
  try {
    const registration = await getPushRegistration();
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      toast('Este dispositivo não tem uma inscrição push ativa.');
      return;
    }
    const data = subscription.toJSON();
    await api('/api/push/subscriptions', {
      method: 'DELETE',
      admin,
      body: JSON.stringify({ recipient, endpoint: data.endpoint, keys: data.keys })
    });
    await subscription.unsubscribe();
    toast('Notificações push desativadas neste dispositivo.');
  } catch (error) {
    toast(error.message);
  }
}
$('enableNotifications').addEventListener('click', () => enablePushNotifications('ADMIN', true));
$('disableNotifications').addEventListener('click', () => disablePushNotifications('ADMIN', true));
$('partnerPushEnable').addEventListener('click', () => enablePushNotifications('PARTNER'));
$('partnerPushDisable').addEventListener('click', () => disablePushNotifications('PARTNER'));
$('partnerNotificationsRead').addEventListener('click', async () => {
  try {
    await api('/api/partner/notifications/read', { method: 'PATCH' });
    await loadPartnerNotifications();
    toast('Seus avisos foram marcados como lidos.');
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
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(console.error);
  });
}
const initialView = new URLSearchParams(location.search).get('view');
if (initialView === 'notifications') showView('notifications');
if (initialView === 'admin') $('adminOpen').click();
setInterval(loadPartnerNotifications, 30000);
loadStore();
