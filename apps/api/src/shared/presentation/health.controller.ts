import { Controller, Get, Inject } from '@nestjs/common';
import { CLOCK_PORT, type ClockPort } from '../domain/ports/clock.port';
import {
  DATABASE_HEALTH_PORT,
  type DatabaseHealthPort,
} from '../domain/ports/database-health.port';

export interface HealthResponseDto {
  status: 'ok';
  timestamp: string;
  uptimeSec: number;
  db: 'ok' | 'error';
}

@Controller('health')
export class HealthController {
  constructor(
    @Inject(CLOCK_PORT) private readonly clock: ClockPort,
    @Inject(DATABASE_HEALTH_PORT) private readonly dbHealth: DatabaseHealthPort,
  ) {}

  @Get()
  getHealth(): HealthResponseDto {
    let db: 'ok' | 'error' = 'error';
    try {
      db = this.dbHealth.ping() ? 'ok' : 'error';
    } catch {
      db = 'error';
    }

    return {
      status: 'ok',
      timestamp: this.clock.nowIso(),
      uptimeSec: Math.floor(process.uptime()),
      db,
    };
  }
}
