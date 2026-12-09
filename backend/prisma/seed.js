import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const user = await prisma.user.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, name: 'Meu amor', points: 120 }
  });

  const defaults = [
    { name: 'Vale jantar romântico', description: 'Um jantar escolhido por você, com direito a sobremesa.', price: 750, emoji: '🍝' },
    { name: 'Vale noite de cinema', description: 'Filme, doces e companhia garantida.', price: 450, emoji: '🎬' },
    { name: 'Vale massagem', description: 'Uma massagem relaxante feita por mim.', price: 40, emoji: '💆‍♀️' }
  ];

  for (const reward of defaults) {
    const existing = await prisma.reward.findFirst({ where: { name: reward.name } });
    if (!existing) await prisma.reward.create({ data: reward });
  }

  console.log(`Seed concluído. Usuário ${user.id} preservado/criado; recompensas padrão adicionadas apenas se ausentes.`);
}

main()
  .catch(error => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
