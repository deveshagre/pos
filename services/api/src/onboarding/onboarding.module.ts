import { Module } from '@nestjs/common';
import { OnboardingController } from './onboarding.controller';
import { DrizzleOnboardingRepository } from './onboarding.repository';
import { ONBOARDING_DATA_SOURCE, OnboardingService } from './onboarding.service';

@Module({
  controllers: [OnboardingController],
  providers: [
    DrizzleOnboardingRepository,
    {
      provide: ONBOARDING_DATA_SOURCE,
      useExisting: DrizzleOnboardingRepository,
    },
    OnboardingService,
  ],
  exports: [OnboardingService],
})
export class OnboardingModule {}
