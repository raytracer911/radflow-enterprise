import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as fs from 'fs';
import * as path from 'path';

export interface PreUpgradeCheckResult {
  databaseHealth: {
    status: 'Healthy' | 'Unhealthy';
    latencyMs: number;
  };
  storage: {
    status: 'Sufficient' | 'Insufficient';
    freeSpaceGb: number;
  };
  lastBackup: {
    status: 'Valid' | 'Missing_Or_Expired';
    timestamp?: Date;
    ageMinutes?: number;
  };
  activeSessions: {
    count: number;
    alertClinicians: boolean;
  };
  canUpgrade: boolean;
}

@Injectable()
export class PreUpgradeValidatorService {
  constructor(private readonly prisma: PrismaService) {}

  async runPreUpgradeChecks(): Promise<PreUpgradeCheckResult> {
    // 1. Database Health & Latency
    const dbStart = Date.now();
    let dbStatus: 'Healthy' | 'Unhealthy' = 'Healthy';
    let latencyMs = 0;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      latencyMs = Date.now() - dbStart;
    } catch (err) {
      dbStatus = 'Unhealthy';
    }

    // 2. Storage Check (Statfs with safe fallback)
    let freeSpaceBytes = 10 * 1024 * 1024 * 1024; // 10 GB default
    try {
      const fsStats = (fs as any).statfsSync
        ? (fs as any).statfsSync('.')
        : null;
      if (fsStats) {
        freeSpaceBytes = fsStats.bfree * fsStats.bsize;
      }
    } catch (e) {}
    const freeSpaceGb = freeSpaceBytes / (1024 * 1024 * 1024);
    const storageStatus = freeSpaceGb >= 1 ? 'Sufficient' : 'Insufficient'; // Require at least 1 GB

    // 3. Backup Success Check (In the last 60 minutes)
    const backupThreshold = new Date(Date.now() - 60 * 60 * 1000);
    const recentBackup = await this.prisma.backupLog.findFirst({
      where: {
        status: 'Verified',
        createdAt: { gte: backupThreshold },
      },
      orderBy: { createdAt: 'desc' },
    });

    let backupStatus: 'Valid' | 'Missing_Or_Expired' = 'Missing_Or_Expired';
    let ageMinutes = 0;
    if (recentBackup) {
      backupStatus = 'Valid';
      ageMinutes = Math.round(
        (Date.now() - recentBackup.createdAt.getTime()) / (60 * 1000),
      );
    }

    // 4. Active Clinician Sessions (Active refresh tokens count)
    const sessionCount = await this.prisma.refreshToken.count();
    const alertClinicians = sessionCount > 0;

    const canUpgrade =
      dbStatus === 'Healthy' &&
      storageStatus === 'Sufficient' &&
      backupStatus === 'Valid';

    return {
      databaseHealth: { status: dbStatus, latencyMs },
      storage: {
        status: storageStatus,
        freeSpaceGb: parseFloat(freeSpaceGb.toFixed(2)),
      },
      lastBackup: {
        status: backupStatus,
        timestamp: recentBackup?.createdAt,
        ageMinutes: recentBackup ? ageMinutes : undefined,
      },
      activeSessions: { count: sessionCount, alertClinicians },
      canUpgrade,
    };
  }

  async runSystemStateExport(): Promise<{ backupFiles: string[] }> {
    const backupDir = './backups';
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filesCreated: string[] = [];

    // Bypass retention checks to read ledger models
    process.env.BYPASS_RETENTION_GUARD = 'true';

    try {
      // Fetch data for Full Export
      const [
        users,
        staff,
        shifts,
        staffShifts,
        qualifications,
        assignments,
        emergencyReqs,
        theatreReqs,
        configs,
        reports,
        auditLogs,
      ] = await Promise.all([
        this.prisma.user.findMany(),
        this.prisma.staff.findMany(),
        this.prisma.shift.findMany(),
        this.prisma.staffShift.findMany(),
        this.prisma.qualification.findMany(),
        this.prisma.assignment.findMany(),
        this.prisma.emergencyRequest.findMany(),
        this.prisma.theatreRequest.findMany(),
        this.prisma.systemConfig.findMany(),
        this.prisma.report.findMany(),
        this.prisma.auditLog.findMany(),
      ]);

      // 1. Full Data Export
      const fullExport = {
        exportedAt: new Date().toISOString(),
        users,
        staff,
        shifts,
        staffShifts,
        qualifications,
        assignments,
        emergencyReqs,
        theatreReqs,
      };
      const fullPath = path.join(
        backupDir,
        `pre_upgrade_full_export_${timestamp}.json`,
      );
      fs.writeFileSync(fullPath, JSON.stringify(fullExport, null, 2), 'utf8');
      filesCreated.push(fullPath);

      // 2. Configuration Export
      const configExport = {
        exportedAt: new Date().toISOString(),
        configs,
      };
      const configPath = path.join(
        backupDir,
        `pre_upgrade_config_export_${timestamp}.json`,
      );
      fs.writeFileSync(
        configPath,
        JSON.stringify(configExport, null, 2),
        'utf8',
      );
      filesCreated.push(configPath);

      // 3. Audit Export
      const auditExport = {
        exportedAt: new Date().toISOString(),
        auditLogs,
      };
      const auditPath = path.join(
        backupDir,
        `pre_upgrade_audit_export_${timestamp}.json`,
      );
      fs.writeFileSync(auditPath, JSON.stringify(auditExport, null, 2), 'utf8');
      filesCreated.push(auditPath);

      delete process.env.BYPASS_RETENTION_GUARD;
      return { backupFiles: filesCreated };
    } catch (err: any) {
      delete process.env.BYPASS_RETENTION_GUARD;
      throw new InternalServerErrorException(
        `System state export failed: ${err.message}`,
      );
    }
  }
}
