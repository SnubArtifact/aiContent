import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Allow multiple frontend origins via comma-separated CORS_ORIGIN. In
  // production set this to your deployed frontend URL (e.g.
  // https://viral-frontend.onrender.com). Localhost stays allowed for dev.
  const extraOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({
    origin: [
      'http://localhost:3000',
      'http://localhost:3002',
      ...extraOrigins,
    ],
    credentials: true,
  });

  const port = Number(process.env.PORT) || 3001;
  // Bind to 0.0.0.0 so Render / Docker can route external traffic.
  await app.listen(port, '0.0.0.0');

  console.log(`🚀 Backend listening on 0.0.0.0:${port}`);
}

bootstrap();
