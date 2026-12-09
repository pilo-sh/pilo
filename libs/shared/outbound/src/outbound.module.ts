import { type DynamicModule, Global, Module } from '@nestjs/common';
import { OutboundGate } from './outbound-gate.js';
import { OUTBOUND_GATE } from './outbound.constants.js';
import type { OutboundPolicy } from './outbound.types.js';

// The instance's outbound gate, for every domain that connects to a destination an application
// set. The composition root of each process gives it the policy, read from the configuration.
@Global()
@Module({})
export class OutboundModule {
  static forRoot(policy: OutboundPolicy): DynamicModule {
    return {
      module: OutboundModule,
      providers: [{ provide: OUTBOUND_GATE, useValue: new OutboundGate(policy) }],
      exports: [OUTBOUND_GATE],
    };
  }
}
