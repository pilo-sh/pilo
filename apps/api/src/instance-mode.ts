import { Logger } from '@nestjs/common';
import type { ApiConfig, InstanceMode } from '@pilo/config';

// The API records who runs the instance at each start (#401). A change is worth a line at warn
// level: from then on a worker configured for the previous mode refuses to run.
export function announceInstanceMode(
  previous: InstanceMode | undefined,
  config: Pick<ApiConfig, 'instanceMode'>,
  logger: Pick<Logger, 'warn'> = new Logger('Instance'),
): void {
  if (previous !== undefined && previous !== config.instanceMode) {
    logger.warn(
      `This instance was ${previous} and is now ${config.instanceMode}: its worker must be configured the same way (INSTANCE_MODE)`,
    );
  }
}
