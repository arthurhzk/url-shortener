import {
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Min,
} from 'class-validator';

export class CreateUrlDto {
  @IsUrl({ require_protocol: true }, { message: 'originalUrl must be a valid URL' })
  originalUrl!: string;

  @IsOptional()
  @IsString()
  @Length(3, 20)
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'customCode must be alphanumeric, underscore, or hyphen',
  })
  customCode?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expiresIn?: number;
}
