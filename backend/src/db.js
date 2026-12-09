import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

export async function ensureUser() {
  return prisma.user.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, name: 'Meu amor', points: 0 }
  });
}
