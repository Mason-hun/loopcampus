import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsArray,
  IsInt,
  IsIn,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  ArrayMaxSize,
  ValidateNested,
  ValidateIf,
  Min,
  MinLength,
} from 'class-validator';
import {
  ExchangeMethod,
  ItemCondition,
  ListingCategory,
} from '../generated/prisma/client.js';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CloudinaryImageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  publicId!: string;

  @IsString()
  @MaxLength(500)
  secureUrl!: string;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  version!: number;

  @IsString()
  @Matches(/^[a-f0-9]{40}$/i)
  signature!: string;

  @IsIn(['jpg', 'png', 'webp'])
  format!: string;
}

export class CreateListingDto {
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(3000)
  description!: string;

  @IsEnum(ListingCategory)
  category!: ListingCategory;

  @IsEnum(ItemCondition)
  condition!: ItemCondition;

  @IsEnum(ExchangeMethod)
  exchangeMethod!: ExchangeMethod;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'number' ? String(value) : value))
  @IsString()
  @Matches(/^\d{1,8}(?:\.\d{1,2})?$/)
  price?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  desiredExchange?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => CloudinaryImageDto)
  images?: CloudinaryImageDto[];
}

export class UpdateListingDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(3000)
  description?: string;

  @IsOptional()
  @IsEnum(ListingCategory)
  category?: ListingCategory;

  @IsOptional()
  @IsEnum(ItemCondition)
  condition?: ItemCondition;

  @IsOptional()
  @IsEnum(ExchangeMethod)
  exchangeMethod?: ExchangeMethod;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'number' ? String(value) : value))
  @IsString()
  @Matches(/^\d{1,8}(?:\.\d{1,2})?$/)
  price?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  desiredExchange?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => CloudinaryImageDto)
  images?: CloudinaryImageDto[];
}

export class BrowseListingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;

  @IsOptional()
  @IsEnum(ListingCategory)
  category?: ListingCategory;

  @IsOptional()
  @IsEnum(ItemCondition)
  condition?: ItemCondition;

  @IsOptional()
  @IsEnum(ExchangeMethod)
  exchangeMethod?: ExchangeMethod;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  q?: string;
}
