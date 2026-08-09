import { Module, Global } from '@nestjs/common';
import Redis from 'ioredis';
import RedisMock from 'ioredis-mock';

@Global()
@Module({
  providers: [
    {
      provide: 'REDIS_CLIENT',
      useFactory: () => {
        if (process.env.USE_REDIS_MOCK === 'true' || (process.env.NODE_ENV === 'production' && !process.env.REDIS_URL && !process.env.REDIS_HOST)) {
          return new RedisMock();
        }
        try {
          const client = process.env.REDIS_URL
            ? new Redis(process.env.REDIS_URL, {
                maxRetriesPerRequest: 1,
                retryStrategy: () => null,
                lazyConnect: true,
                enableOfflineQueue: false,
              })
            : new Redis({
                host: process.env.REDIS_HOST || '127.0.0.1',
                port: parseInt(process.env.REDIS_PORT || '6379', 10),
                password: process.env.REDIS_PASSWORD || undefined,
                maxRetriesPerRequest: 1,
                retryStrategy: () => null,
                lazyConnect: true,
                enableOfflineQueue: false,
              });

          client.on('error', (err) => {
            console.warn('[Redis] Connection error, using fallback mock:', err.message);
          });

          // Connect eagerly. With lazyConnect + enableOfflineQueue:false the very
          // first command after start-up was rejected with "Stream isn't writeable"
          // because the socket had not opened yet — which made the first login
          // after every backend restart fail with a 500.
          client.connect().catch((err) => {
            console.warn(
              '[Redis] Initial connection failed; cache-backed features will degrade gracefully:',
              err?.message || err,
            );
          });

          return client;
        } catch {
          return new RedisMock();
        }
      },
    },
  ],
  exports: ['REDIS_CLIENT'],
})
export class RedisModule {}
