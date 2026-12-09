import { ADMIN_FIRST_RUN } from '@pilo/admins';
import { Global, Module, type DynamicModule } from '@nestjs/common';

// An instance configured with an operator key is run through the operator API (ADR-022 § 5): it
// has no first run. The admins domain reads that here, never the configuration itself.
@Global()
@Module({})
export class AdminFirstRunModule {
  static forRoot(operated: boolean): DynamicModule {
    return {
      module: AdminFirstRunModule,
      providers: [{ provide: ADMIN_FIRST_RUN, useValue: { closed: operated } }],
      exports: [ADMIN_FIRST_RUN],
    };
  }
}
