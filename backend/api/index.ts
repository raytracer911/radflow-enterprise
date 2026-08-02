import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';

const server = express();
let isAppInitialized = false;

async function bootstrap() {
  if (!isAppInitialized) {
    const app = await NestFactory.create(
      AppModule,
      new ExpressAdapter(server),
      { logger: ['error', 'warn'] },
    );

    app.enableCors({
      origin: '*',
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    });

    app.setGlobalPrefix('api/v1');
    await app.init();
    isAppInitialized = true;
  }
}

export default async function handler(req: any, res: any) {
  try {
    await bootstrap();
    return server(req, res);
  } catch (err: any) {
    console.error('Vercel Handler Error:', err);
    res.status(500).json({ statusCode: 500, message: err.message || 'Internal Server Error' });
  }
}
