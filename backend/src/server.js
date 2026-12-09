import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { sendNotification, setVapidDetails } from 'web-push';
import { prisma, ensureUser } from './db.js';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_KEY = process.env.ADMIN_KEY;
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT;
const vapidValues = [VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT];
const pushEnabled = vapidValues.every(Boolean);
const pushServiceHosts = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com'
]);

if (!ADMIN_KEY) throw new Error('ADMIN_KEY precisa estar configurada.');
if (vapidValues.some(Boolean) && !pushEnabled) {
  throw new Error('Configure VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT em conjunto.');
}
if (pushEnabled) {
  setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} else {
  console.warn('Web Push desativado: configure as três variáveis VAPID para ativá-lo.');
}

app.use(cors());
app.use(express.json({ limit: '16kb' }));

function adminOnly(req, res, next) {
  const key = req.header('x-admin-key');
  if (!key || key !== ADMIN_KEY) {
    return res.status(401).json({ error: 'Chave administrativa inválida.' });
  }
  next();
}

function pushRecipientAccess(req, res, next) {
  if (!['ADMIN', 'PARTNER'].includes(req.body?.recipient)) {
    return res.status(400).json({ error: 'Destinatário de push inválido.' });
  }
  if (req.body.recipient === 'ADMIN') return adminOnly(req, res, next);
  next();
}

function parseSubscription(subscription) {
  if (!subscription || typeof subscription !== 'object') return null;
  const { endpoint, keys } = subscription;
  if (
    typeof endpoint !== 'string' ||
    endpoint.length > 2048 ||
    typeof keys?.p256dh !== 'string' ||
    typeof keys?.auth !== 'string' ||
    keys.p256dh.length > 1024 ||
    keys.auth.length > 1024
  ) {
    return null;
  }
  try {
    const url = new URL(endpoint);
    if (
      url.protocol !== 'https:' ||
      !pushServiceHosts.has(url.hostname.toLowerCase()) ||
      url.username ||
      url.password ||
      (url.port && url.port !== '443')
    ) return null;
  } catch {
    return null;
  }
  if (!/^[A-Za-z0-9_-]+$/.test(keys.p256dh) || !/^[A-Za-z0-9_-]+$/.test(keys.auth)) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

async function addNotification(tx, title, message, recipient = 'ADMIN') {
  return tx.notification.create({ data: { title, message, recipient, read: false } });
}

async function sendPushNotification(notification, url) {
  if (!pushEnabled) return;

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { recipient: notification.recipient }
  });
  if (!subscriptions.length) {
    console.warn(`Push do ValeLove não enviado: nenhum dispositivo inscrito para ${notification.recipient}.`);
    return;
  }

  await Promise.all(subscriptions.map(async subscription => {
    try {
      const response = await sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth }
      }, JSON.stringify({
        title: notification.title,
        body: notification.message.slice(0, 400),
        tag: notification.id,
        url
      }), { TTL: 3600 });
      console.info(`Push do ValeLove aceito pelo serviço para ${subscription.recipient} (HTTP ${response.statusCode}).`);
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await prisma.pushSubscription.deleteMany({ where: { id: subscription.id } });
        console.info(`Inscrição push expirada removida (${error.statusCode}).`);
      } else {
        console.error(
          `Falha ao enviar push para ${subscription.recipient} (HTTP ${error.statusCode || 'desconhecido'}): ${error.message}`
        );
      }
    }
  }));
}

function queuePush(notification, url) {
  void sendPushNotification(notification, url).catch(error => {
    console.error('Falha ao processar notificações push.', error);
  });
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', app: 'ValeLove API' }));

app.get('/api/push/vapid-public-key', (_req, res) => {
  if (!pushEnabled) return res.status(503).json({ error: 'Notificações push não estão configuradas.' });
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

app.post('/api/push/subscriptions', pushRecipientAccess, async (req, res) => {
  if (!pushEnabled) return res.status(503).json({ error: 'Notificações push não estão configuradas.' });
  const subscription = parseSubscription(req.body.subscription);
  if (!subscription) return res.status(400).json({ error: 'Inscrição push inválida.' });

  try {
    const recipient = req.body.recipient;
    const existing = await prisma.pushSubscription.findUnique({ where: { endpoint: subscription.endpoint } });
    if (existing) {
      if (
        existing.recipient !== recipient ||
        existing.p256dh !== subscription.p256dh ||
        existing.auth !== subscription.auth
      ) {
        return res.status(409).json({ error: 'Este dispositivo já está inscrito para outro destinatário.' });
      }
      return res.json({ registered: true, recipient });
    }

    await prisma.pushSubscription.create({ data: { ...subscription, recipient } });
    res.status(201).json({ registered: true, recipient });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Esta inscrição já foi registrada.' });
    }
    console.error(error);
    res.status(500).json({ error: 'Não foi possível registrar a inscrição push.' });
  }
});

app.delete('/api/push/subscriptions', pushRecipientAccess, async (req, res) => {
  const subscription = parseSubscription({
    endpoint: req.body.endpoint,
    keys: req.body.keys
  });
  if (!subscription) return res.status(400).json({ error: 'Inscrição push inválida.' });

  try {
    const existing = await prisma.pushSubscription.findUnique({
      where: { endpoint: subscription.endpoint }
    });
    if (
      existing &&
      (
        existing.recipient !== req.body.recipient ||
        existing.p256dh !== subscription.p256dh ||
        existing.auth !== subscription.auth
      )
    ) {
      return res.status(409).json({ error: 'Esta inscrição pertence a outro destinatário ou dispositivo.' });
    }

    const result = await prisma.pushSubscription.deleteMany({
      where: { ...subscription, recipient: req.body.recipient }
    });
    res.json({ removed: result.count > 0 });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Não foi possível remover a inscrição push.' });
  }
});

app.get('/api/partner/notifications', async (_req, res) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { recipient: 'PARTNER' },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    res.json(notifications);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Não foi possível carregar os avisos.' });
  }
});

app.patch('/api/partner/notifications/read', async (_req, res) => {
  try {
    await prisma.notification.updateMany({
      where: { recipient: 'PARTNER', read: false },
      data: { read: true }
    });
    res.json({ message: 'Notificações marcadas como lidas.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Não foi possível atualizar os avisos.' });
  }
});

app.get('/api/store', async (_req, res) => {
  const [user, rewards] = await Promise.all([
    ensureUser(),
    prisma.reward.findMany({ where: { active: true }, orderBy: { createdAt: 'desc' } })
  ]);
  res.json({
    user: { name: user.name, points: user.points },
    rewards
  });
});

app.get('/api/wallet', async (_req, res) => {
  const wallet = await prisma.voucher.findMany({ orderBy: { redeemedAt: 'desc' } });
  res.json(wallet);
});

app.post('/api/rewards/:id/redeem', async (req, res) => {
  try {
    const result = await prisma.$transaction(async tx => {
      const reward = await tx.reward.findFirst({ where: { id: req.params.id, active: true } });
      if (!reward) return { status: 404, error: 'Vale não encontrado.' };

      const user = await tx.user.findUnique({ where: { id: 1 } });
      if (!user || user.points < reward.price) {
        return { status: 400, error: 'Você ainda não tem pontos suficientes.' };
      }

      const updatedUser = await tx.user.update({
        where: { id: 1 },
        data: { points: { decrement: reward.price } }
      });
      const voucher = await tx.voucher.create({
        data: {
          rewardId: reward.id,
          name: reward.name,
          description: reward.description,
          emoji: reward.emoji,
          status: 'disponivel'
        }
      });
      await tx.transaction.create({
        data: {
          type: 'resgate',
          amount: -reward.price,
          description: `Resgate: ${reward.name}`
        }
      });
      const notification = await addNotification(
        tx,
        'Novo vale resgatado! 💗',
        `Ela resgatou: ${reward.name}`,
        'ADMIN'
      );
      return { status: 201, points: updatedUser.points, voucher, notification };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    queuePush(result.notification, '?view=admin');
    res.status(result.status).json({
      message: 'Vale resgatado com sucesso!',
      points: result.points,
      voucher: result.voucher
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Não foi possível resgatar o vale.' });
  }
});

app.get('/api/admin/dashboard', adminOnly, async (_req, res) => {
  const [user, rewards, wallet, transactions, notifications] = await Promise.all([
    ensureUser(),
    prisma.reward.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.voucher.findMany({ orderBy: { redeemedAt: 'desc' } }),
    prisma.transaction.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.notification.findMany({
      where: { recipient: 'ADMIN' },
      orderBy: { createdAt: 'desc' }
    })
  ]);
  res.json({
    user,
    rewards,
    wallet,
    transactions,
    notifications
  });
});

app.patch('/api/admin/user', adminOnly, async (req, res) => {
  const points = Number(req.body.points);
  const reason = String(req.body.reason || '').trim() || 'Presente de pontos';
  if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 100000) {
    return res.status(400).json({ error: 'Informe uma quantidade inteira diferente de zero.' });
  }
  const user = await ensureUser();
  if (user.points + points < 0) return res.status(400).json({ error: 'O saldo não pode ficar negativo.' });
  const result = await prisma.$transaction(async tx => {
    const updated = await tx.user.update({
      where: { id: 1 },
      data: { points: { increment: points } }
    });
    await tx.transaction.create({
      data: {
        type: points > 0 ? 'credito' : 'debito',
        amount: points,
        description: reason
      }
    });
    await addNotification(
      tx,
      points > 0 ? 'Pontos adicionados ♡' : 'Pontos retirados',
      `${reason} (${points > 0 ? '+' : ''}${points} pontos)`
    );
    const partnerNotification = await addNotification(
      tx,
      points > 0 ? 'Você recebeu pontos!' : 'Pontos atualizados',
      `${points > 0 ? 'Você recebeu' : 'Foram retirados'} ${Math.abs(points)} pontos. Motivo: ${reason}`,
      'PARTNER'
    );
    return { updated, partnerNotification };
  });
  queuePush(result.partnerNotification, '?view=notifications');
  res.json({ points: result.updated.points });
});

app.post('/api/admin/rewards', adminOnly, async (req, res) => {
  const { name, description, price, emoji } = req.body;
  const numericPrice = Number(price);
  if (!String(name || '').trim() || !Number.isInteger(numericPrice) || numericPrice < 1) {
    return res.status(400).json({ error: 'Nome e preço válido são obrigatórios.' });
  }
  const reward = await prisma.reward.create({
    data: {
      name: String(name).trim(),
      description: String(description || '').trim(),
      price: numericPrice,
      emoji: String(emoji || '💝').slice(0, 8),
      active: true
    }
  });
  await addNotification(prisma, 'Novo vale criado! 💝', `${reward.emoji} ${reward.name} foi adicionado à loja.`);
  res.status(201).json(reward);
});

app.patch('/api/admin/rewards/:id', adminOnly, async (req, res) => {
  const reward = await prisma.reward.findUnique({ where: { id: req.params.id } });
  if (!reward) return res.status(404).json({ error: 'Vale não encontrado.' });
  const updated = await prisma.reward.update({
    where: { id: reward.id },
    data: { active: !reward.active }
  });
  await addNotification(
    prisma,
    updated.active ? 'Vale ativado ♡' : 'Vale ocultado',
    `${updated.emoji} ${updated.name} ${updated.active ? 'voltou para a loja.' : 'foi ocultado da loja.'}`
  );
  res.json(updated);
});

app.patch('/api/admin/wallet/:id/use', adminOnly, async (req, res) => {
  const result = await prisma.$transaction(async tx => {
    const voucher = await tx.voucher.findUnique({ where: { id: req.params.id } });
    if (!voucher) return { status: 404, error: 'Vale não encontrado.' };
    if (voucher.status === 'utilizado') {
      return { status: 400, error: 'Este vale já foi utilizado.' };
    }

    const updatedCount = await tx.voucher.updateMany({
      where: { id: voucher.id, status: voucher.status },
      data: { status: 'utilizado', usedAt: new Date() }
    });
    if (!updatedCount.count) {
      return { status: 400, error: 'Este vale já foi atualizado.' };
    }

    const updated = await tx.voucher.findUnique({ where: { id: voucher.id } });
    await addNotification(
      tx,
      'Vale utilizado ✓',
      `${updated.emoji} ${updated.name} foi marcado como utilizado.`
    );
    const partnerNotification = await addNotification(
      tx,
      'Vale utilizado ✓',
      `${updated.emoji} ${updated.name} foi marcado como utilizado.`,
      'PARTNER'
    );
    return { updated, partnerNotification };
  });
  if (result.error) return res.status(result.status).json({ error: result.error });
  queuePush(result.partnerNotification, '?view=notifications');
  res.json(result.updated);
});

app.patch('/api/admin/notifications/read', adminOnly, async (_req, res) => {
  await prisma.notification.updateMany({
    where: { recipient: 'ADMIN', read: false },
    data: { read: true }
  });
  res.json({ message: 'Notificações marcadas como lidas.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ValeLove API rodando em http://localhost:${PORT}`);
});
