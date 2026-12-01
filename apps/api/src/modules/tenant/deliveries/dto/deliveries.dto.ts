import { IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateDeliveryDto {
  @IsString()
  @MaxLength(80)
  orderRef!: string;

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
  destinationAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  courierName?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  etaMinutes?: number;

  /** When set, the "rider is near" call fires automatically once this time
   * falls within alertLeadMinutes — same scheduled shape as service tickets
   * — instead of requiring the manual "Rider is near" button. */
  @IsOptional()
  @IsDateString()
  estimatedArrivalTime?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  alertLeadMinutes?: number;
}

export class MarkNearDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  etaMinutes?: number;
}

/** Every field optional — drives the live preview on the "test the
 * message" tool, where the tenant is still typing. */
export class PreviewDeliveryMessageDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  orderRef?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  courierName?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  etaMinutes?: number;
}
