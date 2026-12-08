import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
import { readDb, writeDb } from './db.js';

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

app.get('/api/health', (_req, res) => res.json({ status: 'ok', app: 'ValeLove API' }));

app.get('/api/store', (_req, res) => {
  const db = readDb();
  res.json({
    user: { name: db.user.name, points: db.user.points },
    rewards: db.rewards.filter(item => item.active)
  });
});

app.get('/api/wallet', (_req, res) => {
  const db = readDb();
  res.json(db.wallet);
});

app.post('/api/rewards/:id/redeem', (req, res) => {
  const db = readDb();
  const reward = db.rewards.find(item => item.id === req.params.id && item.active);
  if (!reward) return res.status(404).json({ error: 'Vale não encontrado.' });
  if (db.user.points < reward.price) return res.status(400).json({ error: 'Você ainda não tem pontos suficientes.' });

  db.user.points -= reward.price;
  const voucher = {
    id: randomUUID(),
    rewardId: reward.id,
    name: reward.name,
    description: reward.description,
    emoji: reward.emoji,
    status: 'disponivel',
    redeemedAt: new Date().toISOString(),
    usedAt: null
  };
  db.wallet.unshift(voucher);
  db.transactions.unshift({
    id: randomUUID(), type: 'resgate', amount: -reward.price,
    description: `Resgate: ${reward.name}`, createdAt: new Date().toISOString()
  });
  db.notifications.unshift({
    id: randomUUID(), title: 'Novo vale resgatado! 💗',
    message: `Ela resgatou: ${reward.name}`,
    read: false, createdAt: new Date().toISOString()
  });
  writeDb(db);
  res.status(201).json({ message: 'Vale resgatado com sucesso!', points: db.user.points, voucher });
});

app.get('/api/admin/dashboard', adminOnly, (_req, res) => {
  const db = readDb();
  res.json({
    user: db.user,
    rewards: db.rewards,
    wallet: db.wallet,
    transactions: db.transactions,
    notifications: db.notifications
  });
});

app.patch('/api/admin/user', adminOnly, (req, res) => {
  const points = Number(req.body.points);
  const reason = String(req.body.reason || 'Presente de pontos').trim();
  if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 100000) {
    return res.status(400).json({ error: 'Informe uma quantidade inteira diferente de zero.' });
  }
  const db = readDb();
  if (db.user.points + points < 0) return res.status(400).json({ error: 'O saldo não pode ficar negativo.' });
  db.user.points += points;
  db.transactions.unshift({
    id: randomUUID(), type: points > 0 ? 'credito' : 'debito',
    amount: points, description: reason, createdAt: new Date().toISOString()
  });
  writeDb(db);
  res.json({ points: db.user.points });
});

app.post('/api/admin/rewards', adminOnly, (req, res) => {
  const { name, description, price, emoji } = req.body;
  const numericPrice = Number(price);
  if (!String(name || '').trim() || !Number.isInteger(numericPrice) || numericPrice < 1) {
    return res.status(400).json({ error: 'Nome e preço válido são obrigatórios.' });
  }
  const db = readDb();
  const reward = {
    id: randomUUID(), name: String(name).trim(),
    description: String(description || '').trim(),
    price: numericPrice, emoji: String(emoji || '💝').slice(0, 8), active: true
  };
  db.rewards.unshift(reward);
  writeDb(db);
  res.status(201).json(reward);
});

app.patch('/api/admin/rewards/:id', adminOnly, (req, res) => {
  const db = readDb();
  const reward = db.rewards.find(item => item.id === req.params.id);
  if (!reward) return res.status(404).json({ error: 'Vale não encontrado.' });
  reward.active = !reward.active;
  writeDb(db);
  res.json(reward);
});

app.patch('/api/admin/wallet/:id/use', adminOnly, (req, res) => {
  const db = readDb();
  const voucher = db.wallet.find(item => item.id === req.params.id);
  if (!voucher) return res.status(404).json({ error: 'Vale não encontrado.' });
  if (voucher.status === 'utilizado') return res.status(400).json({ error: 'Este vale já foi utilizado.' });
  voucher.status = 'utilizado';
  voucher.usedAt = new Date().toISOString();
  writeDb(db);
  res.json(voucher);
});

app.patch('/api/admin/notifications/read', adminOnly, (_req, res) => {
  const db = readDb();
  db.notifications.forEach(item => { item.read = true; });
  writeDb(db);
  res.json({ message: 'Notificações marcadas como lidas.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ValeLove API rodando em http://localhost:${PORT}`);
});
