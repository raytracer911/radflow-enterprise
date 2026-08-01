export interface SystemConfig {
  enableHl7Broker: boolean;
  enablePacsSync: boolean;
  standaloneMode: boolean;
  concurrentSessionLimit: 'SINGLE' | 'MULTIPLE' | 'UNLIMITED';
  tokenExpiryMinutes: number;
  retentionPeriodDays: number;
}
