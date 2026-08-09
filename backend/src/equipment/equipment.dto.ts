import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsBoolean, IsOptional, IsNumber, IsIn } from 'class-validator';

export class CreateEquipmentDto {
  @ApiProperty({ example: 'Siemens SOMATOM Force Dual-Source CT', description: 'Machine / Scanner name' })
  @IsNotEmpty()
  @IsString()
  name: string;

  @ApiProperty({
    example: 'CT',
    description: 'Modality type',
    enum: ['C-Arm', 'CBCT', 'X-Ray', 'CT', 'MRI', 'Ultrasound', 'BMD', 'Mammogram', 'Fluoroscopy'],
  })
  @IsNotEmpty()
  @IsString()
  @IsIn(['C-Arm', 'CBCT', 'X-Ray', 'CT', 'MRI', 'Ultrasound', 'BMD', 'Mammogram', 'Fluoroscopy', 'Portable X-Ray', 'Portable Ultrasound'])
  modality: string;

  @ApiProperty({ example: 'ED Trauma Bay CT Suite', description: 'Room, bay, or physical hospital location' })
  @IsNotEmpty()
  @IsString()
  room: string;

  @ApiPropertyOptional({ example: 'Siemens Healthineers', description: 'Manufacturer name' })
  @IsOptional()
  @IsString()
  manufacturer?: string;

  @ApiPropertyOptional({ example: 'SOMATOM Force', description: 'Equipment model' })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional({ example: 'SN-CT-982341', description: 'Serial number or asset tag' })
  @IsOptional()
  @IsString()
  serialNumber?: string;

  @ApiPropertyOptional({ example: 'CT_TRAUMA_01', description: 'DICOM AE Title' })
  @IsOptional()
  @IsString()
  aeTitle?: string;

  @ApiPropertyOptional({ example: '192.168.10.45', description: 'DICOM Network IP' })
  @IsOptional()
  @IsString()
  ipAddress?: string;

  @ApiPropertyOptional({ example: 104, description: 'DICOM Network Port' })
  @IsOptional()
  @IsNumber()
  port?: number;

  @ApiPropertyOptional({
    example: 'Operational',
    description: 'Operational status',
    enum: ['Operational', 'In Use', 'Maintenance', 'Calibrating', 'Offline'],
  })
  @IsOptional()
  @IsString()
  @IsIn(['Operational', 'In Use', 'Maintenance', 'Calibrating', 'Offline'])
  status?: string;

  @ApiPropertyOptional({ example: false, description: 'Whether the equipment is a mobile / portable unit' })
  @IsOptional()
  @IsBoolean()
  isPortable?: boolean;

  @ApiPropertyOptional({ example: 'Emergency Imaging', description: 'Department assignment' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ example: '2026-08-01T00:00:00Z', description: 'Last scheduled service date' })
  @IsOptional()
  @IsString()
  lastServiceDate?: string;

  @ApiPropertyOptional({ example: '2026-11-01T00:00:00Z', description: 'Next scheduled service date' })
  @IsOptional()
  @IsString()
  nextServiceDate?: string;

  @ApiPropertyOptional({ example: 'Primary trauma CT scanner with dedicated cardiac acquisition capability', description: 'Clinical & engineering notes' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateEquipmentDto {
  @ApiPropertyOptional({ example: 'Siemens SOMATOM Force CT' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    example: 'CT',
    enum: ['C-Arm', 'CBCT', 'X-Ray', 'CT', 'MRI', 'Ultrasound', 'BMD', 'Mammogram', 'Fluoroscopy'],
  })
  @IsOptional()
  @IsString()
  modality?: string;

  @ApiPropertyOptional({ example: 'ED Trauma Bay CT Suite' })
  @IsOptional()
  @IsString()
  room?: string;

  @ApiPropertyOptional({ example: 'Siemens Healthineers' })
  @IsOptional()
  @IsString()
  manufacturer?: string;

  @ApiPropertyOptional({ example: 'SOMATOM Force' })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional({ example: 'SN-CT-982341' })
  @IsOptional()
  @IsString()
  serialNumber?: string;

  @ApiPropertyOptional({ example: 'CT_TRAUMA_01' })
  @IsOptional()
  @IsString()
  aeTitle?: string;

  @ApiPropertyOptional({ example: '192.168.10.45' })
  @IsOptional()
  @IsString()
  ipAddress?: string;

  @ApiPropertyOptional({ example: 104 })
  @IsOptional()
  @IsNumber()
  port?: number;

  @ApiPropertyOptional({
    example: 'Operational',
    enum: ['Operational', 'In Use', 'Maintenance', 'Calibrating', 'Offline'],
  })
  @IsOptional()
  @IsString()
  @IsIn(['Operational', 'In Use', 'Maintenance', 'Calibrating', 'Offline'])
  status?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isPortable?: boolean;

  @ApiPropertyOptional({ example: 'Emergency Imaging' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ example: '2026-08-01T00:00:00Z' })
  @IsOptional()
  @IsString()
  lastServiceDate?: string;

  @ApiPropertyOptional({ example: '2026-11-01T00:00:00Z' })
  @IsOptional()
  @IsString()
  nextServiceDate?: string;

  @ApiPropertyOptional({ example: 'Maintenance completed.' })
  @IsOptional()
  @IsString()
  notes?: string;
}
