import { Module } from '@nestjs/common';
import { HolidayModule } from '../holiday/holiday.module';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { ExternalCalendarService } from './external-calendar.service';

@Module({
  imports: [HolidayModule],
  controllers: [CalendarController],
  providers: [CalendarService, ExternalCalendarService],
  exports: [CalendarService, ExternalCalendarService],
})
export class CalendarModule {}
