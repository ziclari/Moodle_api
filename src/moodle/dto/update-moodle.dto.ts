import { PartialType } from '@nestjs/mapped-types';
import { CreateMoodleDto } from './create-moodle.dto';

export class UpdateMoodleDto extends PartialType(CreateMoodleDto) {}
