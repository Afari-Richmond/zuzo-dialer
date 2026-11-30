import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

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
}

export class MarkNearDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  etaMinutes?: number;
}
