import { DynamicModule, Module, Global } from '@nestjs/common';

@Global()
@Module({})
export class BullModule {
  static forRootAsync(options: any): DynamicModule {
    return {
      module: BullModule,
      providers: [],
      exports: [],
    };
  }

  static registerQueue(options: any): DynamicModule {
    const queueName = typeof options === 'string' ? options : options.name;
    const queueProvider = {
      provide: `BullQueue_${queueName}`,
      useValue: {
        add: async () => ({ id: 'mock-job', data: {} }),
        process: () => {},
        on: () => {},
        getJobs: async () => [],
      },
    };

    return {
      module: BullModule,
      providers: [queueProvider],
      exports: [queueProvider],
    };
  }
}
