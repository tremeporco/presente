import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.notification.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.voucher.deleteMany();
  await prisma.reward.deleteMany();
  await prisma.user.deleteMany();

  await prisma.user.create({
    data: {
      id: 1,
      name: 'Meu amor',
      points: 120
    }
  });

  await prisma.reward.createMany({
    data: [
      { name: 'Vale jantar romântico', description: 'Um jantar escolhido por você, com direito a sobremesa.', price: 750, emoji: '🍝' },
      { name: 'Vale noite de cinema', description: 'Filme, doces e companhia garantida.', price: 450, emoji: '🎬' },
      { name: 'Vale massagem', description: 'Uma massagem relaxante feita por mim.', price: 40, emoji: '💆‍♀️' }
    ]
  });
}

main()
  .catch(error => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
