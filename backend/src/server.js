import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { prisma, ensureUser } from './db.js';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_KEY = process.env.ADMIN_KEY || '4321';

app.use(cors());
app.use(express.json());

function adminOnly(req, res, next) {
  const key = req.header('x-admin-key');
  if (!key || key !== ADMIN_KEY) {
    return res.status(401).json({ error: 'Chave administrativa inválida.' });
  }
  next();
}

async function addNotification(tx, title, message) {
  await tx.notification.create({ data: { title, message, read: false } });
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', app: 'ValeLove API' }));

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
      await addNotification(tx, 'Novo vale resgatado! 💗', `Ela resgatou: ${reward.name}`);
      return { status: 201, points: updatedUser.points, voucher };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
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
    prisma.notification.findMany({ orderBy: { createdAt: 'desc' } })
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
  const reason = String(req.body.reason || 'Presente de pontos').trim();
  if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 100000) {
    return res.status(400).json({ error: 'Informe uma quantidade inteira diferente de zero.' });
  }
  const user = await ensureUser();
  if (user.points + points < 0) return res.status(400).json({ error: 'O saldo não pode ficar negativo.' });
  const updatedUser = await prisma.$transaction(async tx => {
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
    return updated;
  });
  res.json({ points: updatedUser.points });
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
  const voucher = await prisma.voucher.findUnique({ where: { id: req.params.id } });
  if (!voucher) return res.status(404).json({ error: 'Vale não encontrado.' });
  if (voucher.status === 'utilizado') return res.status(400).json({ error: 'Este vale já foi utilizado.' });
  const updated = await prisma.voucher.update({
    where: { id: voucher.id },
    data: { status: 'utilizado', usedAt: new Date() }
  });
  await addNotification(prisma, 'Vale utilizado ✓', `${updated.emoji} ${updated.name} foi marcado como utilizado.`);
  res.json(updated);
});

app.patch('/api/admin/notifications/read', adminOnly, async (_req, res) => {
  await prisma.notification.updateMany({ data: { read: true } });
  res.json({ message: 'Notificações marcadas como lidas.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ValeLove API rodando em http://localhost:${PORT}`);
});
