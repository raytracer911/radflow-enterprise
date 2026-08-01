import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ConfigService implements OnModuleInit {
  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureConfig('ris_enabled', 'true');
    await this.ensureConfig('hl7_enabled', 'true');
    await this.ensureConfig('NOTIFICATION_RETRY_COUNT', '3');
    await this.ensureConfig('REMINDER_INTERVAL', '5');
    await this.ensureConfig('ESCALATION_INTERVAL', '15');
    await this.ensureConfig('maintenance_mode', 'false');
  }

  private async ensureConfig(key: string, defaultValue: string) {
    const config = await this.prisma.systemConfig.findFirst({
      where: {
        OR: [
          { configKey: { equals: key, mode: 'insensitive' } },
          { key: { equals: key, mode: 'insensitive' } },
        ],
      },
    });
    if (!config) {
      await this.prisma.systemConfig.create({
        data: {
          configKey: key,
          configValue: defaultValue,
          key,
          value: defaultValue,
        },
      });
      console.log(
        `[Config Seed] Initialized default config key "${key}" to "${defaultValue}".`,
      );
    }
  }

  async get(key: string): Promise<string> {
    const config = await this.prisma.systemConfig.findFirst({
      where: {
        OR: [
          { configKey: { equals: key, mode: 'insensitive' } },
          { key: { equals: key, mode: 'insensitive' } },
        ],
      },
    });
    return config ? config.configValue || config.value || '' : '';
  }

  async getBoolean(key: string): Promise<boolean> {
    const val = await this.get(key);
    return val === 'true';
  }

  async set(key: string, value: string) {
    const config = await this.prisma.systemConfig.findFirst({
      where: {
        OR: [
          { configKey: { equals: key, mode: 'insensitive' } },
          { key: { equals: key, mode: 'insensitive' } },
        ],
      },
    });

    if (config) {
      return this.prisma.systemConfig.update({
        where: { id: config.id },
        data: {
          configValue: value,
          value: value,
        },
      });
    }

    return this.prisma.systemConfig.create({
      data: {
        configKey: key,
        configValue: value,
        key: key,
        value: value,
      },
    });
  }

  async getAll() {
    const configs = await this.prisma.systemConfig.findMany();
    const result: Record<string, string> = {};
    for (const c of configs) {
      const k = c.configKey || c.key;
      const v = c.configValue || c.value || '';
      if (k) {
        result[k] = v;
        result[k.toLowerCase()] = v;
        result[k.toUpperCase()] = v;
      }
    }
    return result;
  }
}
