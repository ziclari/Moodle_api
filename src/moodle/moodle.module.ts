import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { MoodleService } from './moodle.service';
import { MoodleController } from './moodle.controller';

@Module({
  imports: [ConfigModule, HttpModule],
  controllers: [MoodleController],
  providers: [MoodleService],
  exports: [MoodleService],
})
export class MoodleModule {}
