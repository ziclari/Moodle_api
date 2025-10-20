import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import moodleConfig from './config/moodle.config';
import { MoodleModule } from './moodle/moodle.module';
import oauthConfig from './config/oauth.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [moodleConfig, oauthConfig],
    }),
    MoodleModule,
  ],
})
export class AppModule {}
