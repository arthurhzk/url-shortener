import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { RateLimitCreateUrlGuard } from '../rate-limit/rate-limit-create-url.guard';
import { CreateUrlDto } from './dto/create-url.dto';
import { UrlsService } from './urls.service';

@Controller('urls')
export class UrlsController {
  constructor(private readonly urlsService: UrlsService) {}

  @Post()
  @UseGuards(RateLimitCreateUrlGuard)
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateUrlDto) {
    return this.urlsService.create(dto);
  }

  @Get(':code/stats')
  stats(@Param('code') code: string) {
    return this.urlsService.getStats(code);
  }

  @Delete(':code')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('code') code: string) {
    return this.urlsService.remove(code);
  }
}
