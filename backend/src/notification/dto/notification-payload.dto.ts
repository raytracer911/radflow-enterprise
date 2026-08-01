import { IsNotEmpty, IsString, IsEnum, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class NotificationPayloadDto {
  @ApiProperty({
    example: 'Urgent Task Assigned',
    description: 'Notification Title',
  })
  @IsNotEmpty()
  @IsString()
  title: string;

  @ApiProperty({
    example: 'You have been assigned to Case CT-109',
    description: 'Notification Body',
  })
  @IsNotEmpty()
  @IsString()
  body: string;

  @ApiProperty({
    example: 'HIGH',
    description: 'Notification Priority',
    enum: ['CRITICAL', 'HIGH', 'NORMAL', 'LOW'],
  })
  @IsNotEmpty()
  @IsEnum(['CRITICAL', 'HIGH', 'NORMAL', 'LOW'])
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';

  @ApiProperty({
    example: 'ASSIGNMENT',
    description: 'Notification Source Category',
    enum: [
      'EMERGENCY',
      'ASSIGNMENT',
      'THEATRE',
      'C-ARM',
      'SHIFT',
      'ADMINISTRATIVE',
      'INFORMATIONAL',
    ],
  })
  @IsNotEmpty()
  @IsEnum([
    'EMERGENCY',
    'ASSIGNMENT',
    'THEATRE',
    'C-ARM',
    'SHIFT',
    'ADMINISTRATIVE',
    'INFORMATIONAL',
  ])
  type:
    | 'EMERGENCY'
    | 'ASSIGNMENT'
    | 'THEATRE'
    | 'C-ARM'
    | 'SHIFT'
    | 'ADMINISTRATIVE'
    | 'INFORMATIONAL';

  @ApiProperty({
    example: 'a0280eb4-2e4a-4c28-971c-308e9a622359',
    description: 'UUID entity reference link',
  })
  @IsNotEmpty()
  @IsUUID()
  entityId: string;
}
