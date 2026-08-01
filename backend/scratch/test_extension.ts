import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import 'dotenv/config';

async function test() {
  const connectionString = process.env.DATABASE_URL;
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const baseClient = new PrismaClient({ adapter });

  const extended = baseClient.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          console.log(`[EXTENSION HOOK] Model: "${model}", Operation: "${operation}"`);
          return query(args);
        }
      }
    }
  });

  try {
    await extended.auditLog.delete({ where: { id: '00000000-0000-0000-0000-000000000000' } });
  } catch (err: any) {
    console.log('Error thrown:', err.message || err);
  } finally {
    await baseClient.$disconnect();
    await pool.end();
  }
}

test();
