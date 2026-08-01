import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export class UatReleaseGateException extends Error {
  constructor(message: string) {
    super(`UAT Release Gate Violation: ${message}`);
    this.name = 'UatReleaseGateException';
  }
}

@Injectable()
export class UatReleaseGate {
  constructor(private readonly prisma: PrismaService) {}

  async verifyReleaseGate(): Promise<{
    passRate: number;
    total: number;
    resolved: number;
    passed: boolean;
  }> {
    const defects = await this.prisma.uatDefectLedger.findMany();
    const total = defects.length;
    if (total === 0) {
      return {
        passRate: 100,
        total: 0,
        resolved: 0,
        passed: true,
      };
    }

    const resolved = defects.filter((d) => d.status === 'Resolved').length;
    const passRate = (resolved / total) * 100;

    // Check blocking criteria:
    // 1. Pass rate >= 95%
    if (passRate < 95) {
      throw new UatReleaseGateException(
        `Defect pass rate is ${passRate.toFixed(2)}%, which is below the required 95% threshold. (Resolved: ${resolved}/${total})`,
      );
    }

    // 2. Unresolved Critical, Major, or data-protection defects
    const blockingDefects = defects.filter((d) => {
      if (d.status === 'Resolved') {
        return false;
      }
      const isCriticalOrMajor =
        d.severity === 'Critical' || d.severity === 'Major';
      const isDataProtection =
        d.title.toLowerCase().includes('data-protection') ||
        d.title.toLowerCase().includes('data protection') ||
        d.title.toLowerCase().includes('gdpr') ||
        d.title.toLowerCase().includes('hipaa') ||
        d.title.toLowerCase().includes('vulnerability') ||
        d.title.toLowerCase().includes('leak') ||
        d.title.toLowerCase().includes('security') ||
        d.title.toLowerCase().includes('privacy') ||
        d.description.toLowerCase().includes('data-protection') ||
        d.description.toLowerCase().includes('data protection') ||
        d.description.toLowerCase().includes('gdpr') ||
        d.description.toLowerCase().includes('hipaa') ||
        d.description.toLowerCase().includes('vulnerability') ||
        d.description.toLowerCase().includes('leak') ||
        d.description.toLowerCase().includes('security') ||
        d.description.toLowerCase().includes('privacy');

      return isCriticalOrMajor || isDataProtection;
    });

    if (blockingDefects.length > 0) {
      const details = blockingDefects
        .map((d) => `[${d.severity}] ${d.title}`)
        .join(', ');
      throw new UatReleaseGateException(
        `Blocking unresolved defects detected: ${details}`,
      );
    }

    return {
      passRate,
      total,
      resolved,
      passed: true,
    };
  }
}
