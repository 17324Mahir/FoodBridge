import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  configureSwaggerDemo,
  makeSwaggerDemo,
} from './swagger/swagger-demo.js';
import { readPort } from './database/database-options.js';

async function bootstrap() {
  const demo = configureSwaggerDemo();
  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  const config = new DocumentBuilder()
    .setTitle('FoodBridge API')
    .setDescription('API documentation for FoodBridge.')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter your JWT access token.',
      },
      'access-token',
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  const swaggerOptions = demo
    ? await makeSwaggerDemo(app, document)
    : undefined;
  SwaggerModule.setup('apis', app, document, swaggerOptions);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = readPort(process.env.PORT, 3000);
  if (demo) {
    await app.listen(port, '127.0.0.1');
  } else {
    await app.listen(port);
  }
}
await bootstrap();
