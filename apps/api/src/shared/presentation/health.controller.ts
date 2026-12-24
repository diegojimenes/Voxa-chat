import { Controller, Get, Inject } from '@nestjs/common';
import { CLOCK_PORT, type ClockPort } from '../domain/ports/clock.port';

@Controller('health')
export class HealthController {
  constructor(@Inject(CLOCK_PORT) private readonly clock: ClockPort) {}

  @Get()
  getHealth(): { status: 'ok'; timestamp: string } {
    return {
      status: 'ok',
      timestamp: this.clock.nowIso(),
    };
  }
}
