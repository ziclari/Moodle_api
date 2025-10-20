import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import session from 'express-session';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: ['http://localhost:5173', 'http://localhost/moodle'], // agrega tus orígenes
    credentials: true,
  });

  app.use(
    session({
      secret: 'una_clave_segura',
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: false, // 👈 NO uses HTTPS en localhost
        sameSite: 'lax', // 👈 En localhost no puede ser 'none' sin HTTPS
      },
    }),
  );

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
