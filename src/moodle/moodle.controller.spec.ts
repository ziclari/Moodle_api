import { Test, TestingModule } from '@nestjs/testing';
import { MoodleController } from './moodle.controller';
import { MoodleService } from './moodle.service';

describe('MoodleController', () => {
  let controller: MoodleController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MoodleController],
      providers: [MoodleService],
    }).compile();

    controller = module.get<MoodleController>(MoodleController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
