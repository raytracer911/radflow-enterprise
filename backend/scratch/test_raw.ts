import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import 'dotenv/config';

async function test() {
  const connectionString = process.env.DATABASE_URL;
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    console.log('Running user.findFirst...');
    const result = await prisma.user.findFirst();
    console.log('Query result:', result);
  } catch (err: any) {
    console.error('Error during query:', err.message || err);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

test();
