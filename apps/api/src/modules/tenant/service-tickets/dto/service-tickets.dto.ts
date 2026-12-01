import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const SERVICE_TICKET_STATUS_OPTIONS = ['waiting', 'notified', 'cancelled'] as const;

export class CreateServiceTicketDto {
  @IsString()
  @MaxLength(80)
  branchName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  queueName?: string;

  @IsString()
  @MaxLength(40)
  ticketNumber!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  counterLabel?: string;

  @IsString()
  @MinLength(9)
  @MaxLength(20)
  phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @IsInt()
  position?: number;

  @IsISO8601()
  estimatedServiceTime!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  alertLeadMinutes?: number;
}

export class UpdateServiceTicketDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  counterLabel?: string;

  @IsOptional()
  @IsInt()
  position?: number;

  @IsOptional()
  @IsISO8601()
  estimatedServiceTime?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  alertLeadMinutes?: number;

  @IsOptional()
  @IsIn(SERVICE_TICKET_STATUS_OPTIONS)
  status?: (typeof SERVICE_TICKET_STATUS_OPTIONS)[number];
}

/** Every field optional — this drives the live preview on the "test the
 * message" tool, where the tenant is still typing. */
export class PreviewServiceTicketMessageDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  ticketNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  counterLabel?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  leadMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
