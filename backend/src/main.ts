import 'dotenv/config';  
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { AppLogger } from './logger/app-logger.service';
import helmet from 'helmet';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { WsAdapter } from '@nestjs/platform-ws';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });
  
  const logger = app.get(AppLogger);
  app.useLogger(logger);
  
  // Set global prefix to match /api/v1
  app.setGlobalPrefix('api/v1');
  
  // Secure headers via helmet
  app.use(
    helmet({
      contentSecurityPolicy: false, // Avoid blocking Swagger UI resources in development
    }),
  );
  
  // Configure CORS
  app.enableCors({
    origin: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Accept, Authorization',
    credentials: true,
  });
  
  // Validation Pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useWebSocketAdapter(new WsAdapter(app));
  
  // OpenAPI Swagger documentation hook
  const config = new DocumentBuilder()
    .setTitle('Radflow Enterprise API')
    .setDescription('Radflow Enterprise System - Volume 3 REST API Documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/v1/docs', app, document);
  
  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  logger.log(`Application is running on: http://localhost:${port}/api/v1`, 'Bootstrap');
  logger.log(`Swagger documentation available at: http://localhost:${port}/api/v1/docs`, 'Bootstrap');
}
bootstrap();
