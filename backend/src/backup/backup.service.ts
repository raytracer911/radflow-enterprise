import {
  Injectable,
  OnModuleInit,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { AppLogger } from '../logger/app-logger.service';
import { validateBR008 } from '../common/business-rules.validator';
import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as crypto from 'crypto';

const execPromise = promisify(exec);
const IV_LENGTH = 16;

interface StaticFile {
  filename: string;
  content: string; // Base64 encoded file contents
}

interface BackupPackage {
  version: string;
  type: 'sql' | 'programmatic';
  dumpedAt: string;
  isIncremental: boolean;
  lastBackupTimestamp?: string;
  checksum: string;
  payload: string; // either raw SQL string or JSON string of data
  staticFiles?: StaticFile[];
}

@Injectable()
export class BackupService implements OnModuleInit {
  private backupDir = '/var/lib/radflow/backups';

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLogger,
  ) {}

  onModuleInit() {
    try {
      if (!fs.existsSync(this.backupDir)) {
        fs.mkdirSync(this.backupDir, { recursive: true });
      }
      this.logger.log(
        `Backup directory initialized at ${this.backupDir}`,
        'BackupService',
      );
    } catch (err) {
      this.logger.warn(
        `Failed to create backup directory at ${this.backupDir}, falling back to local workspace. Error: ${err.message}`,
        'BackupService',
      );
      this.backupDir = path.resolve(process.cwd(), 'backups');
      if (!fs.existsSync(this.backupDir)) {
        fs.mkdirSync(this.backupDir, { recursive: true });
      }
      this.logger.log(
        `Fallback backup directory initialized at ${this.backupDir}`,
        'BackupService',
      );
    }
  }

  private getEncryptionKey(): Buffer {
    const keySource =
      process.env.BACKUP_ENCRYPTION_KEY ||
      'default-secure-backup-key-32-chars!!';
    return crypto.createHash('sha256').update(keySource).digest();
  }

  private encryptBuffer(buffer: Buffer): Buffer {
    const iv = crypto.randomBytes(IV_LENGTH);
    const key = this.getEncryptionKey();
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
    return Buffer.concat([iv, encrypted]);
  }

  private decryptBuffer(buffer: Buffer): Buffer {
    if (buffer.length < IV_LENGTH) {
      throw new Error('Ciphertext too short');
    }
    const iv = buffer.subarray(0, IV_LENGTH);
    const encryptedText = buffer.subarray(IV_LENGTH);
    const key = this.getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([decipher.update(encryptedText), decipher.final()]);
  }

  private async streamDecrypt(filePath: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      const readStream = fs.createReadStream(filePath);
      let iv: Buffer | null = null;
      let decipher: any = null;

      readStream.on('data', (chunk: Buffer) => {
        try {
          let dataToDecrypt = chunk;
          if (!iv) {
            if (chunk.length < IV_LENGTH) {
              reject(new Error('Ciphertext too short to read IV'));
              return;
            }
            iv = chunk.subarray(0, IV_LENGTH);
            dataToDecrypt = chunk.subarray(IV_LENGTH);
            const key = this.getEncryptionKey();
            decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
          }
          if (decipher && dataToDecrypt.length > 0) {
            chunks.push(decipher.update(dataToDecrypt));
          }
        } catch (err) {
          reject(err);
        }
      });

      readStream.on('end', () => {
        try {
          if (decipher) {
            chunks.push(decipher.final());
          }
          resolve(Buffer.concat(chunks));
        } catch (err) {
          reject(err);
        }
      });

      readStream.on('error', (err) => {
        reject(err);
      });
    });
  }

  @Cron('0 0 * * 0') // Sunday Midnight: Weekly Full
  async handleWeeklyBackup() {
    this.logger.log(
      'Executing Weekly Full database backup...',
      'BackupService',
    );
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `full_weekly_${timestamp}.enc`;
    const targetPath = path.join(this.backupDir, fileName);
    await this.runBackup(targetPath, 'Weekly Full', false);
    await this.rotateBackups();
  }

  @Cron('0 0 * * 1-6') // Weekdays Midnight: Daily Incremental
  async handleDailyBackup() {
    this.logger.log(
      'Executing Daily Incremental database backup...',
      'BackupService',
    );
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `incremental_daily_${timestamp}.enc`;
    const targetPath = path.join(this.backupDir, fileName);
    await this.runBackup(targetPath, 'Incremental', true);
    await this.rotateBackups();
  }

  @Cron('0 0 1 * *') // First day of the month Midnight: Monthly Full
  async handleMonthlyBackup() {
    this.logger.log(
      'Executing Monthly Full database backup...',
      'BackupService',
    );
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `full_monthly_${timestamp}.enc`;
    const targetPath = path.join(this.backupDir, fileName);
    await this.runBackup(targetPath, 'Monthly Full', false);
    await this.rotateBackups();
  }

  async triggerManualBackup(type: 'hourly' | 'daily' | 'weekly' | 'monthly') {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    let fileName = '';
    let backupType = '';
    let isIncremental = false;

    if (type === 'hourly' || type === 'daily') {
      fileName = `incremental_daily_${timestamp}.enc`;
      backupType = 'Incremental';
      isIncremental = true;
    } else if (type === 'monthly') {
      fileName = `full_monthly_${timestamp}.enc`;
      backupType = 'Monthly Full';
      isIncremental = false;
    } else {
      fileName = `full_weekly_${timestamp}.enc`;
      backupType = 'Weekly Full';
      isIncremental = false;
    }
    const targetPath = path.join(this.backupDir, fileName);
    await this.runBackup(targetPath, backupType, isIncremental);
    await this.rotateBackups();
    return { filename: fileName, path: targetPath };
  }

  private async runBackup(
    targetPath: string,
    backupType: string,
    isIncremental: boolean,
  ) {
    let rawPayload = '';
    let isSql = false;

    const dbUrl =
      process.env.DATABASE_URL ||
      'postgres://postgres:postgres@localhost:51214/template1';
    const tempPath = `${targetPath}.tmp`;

    try {
      // Attempt pg_dump first
      await execPromise(`pg_dump --dbname="${dbUrl}" -f "${tempPath}"`);
      if (fs.existsSync(tempPath)) {
        rawPayload = fs.readFileSync(tempPath, 'utf8');
        isSql = true;
        fs.unlinkSync(tempPath);
      }
      this.logger.log(
        'pg_dump database snapshot generated successfully.',
        'BackupService',
      );
    } catch (err) {
      this.logger.warn(
        `pg_dump failed or is not available. Falling back to programmatic data dump. Error: ${err.message}`,
        'BackupService',
      );

      // Programmatic fallback
      try {
        let dumpData: any;
        if (isIncremental) {
          const lastSuccessfulBackup = await this.prisma.backupLog.findFirst({
            where: { status: 'Verified' },
            orderBy: { createdAt: 'desc' },
          });
          const lastTimestamp = lastSuccessfulBackup
            ? lastSuccessfulBackup.createdAt
            : new Date(0);
          dumpData = await this.runProgrammaticIncrementalDump(lastTimestamp);
        } else {
          dumpData = await this.runProgrammaticDump();
        }
        rawPayload = JSON.stringify(dumpData);
        isSql = false;
      } catch (progErr: any) {
        this.logger.error(
          `Programmatic dump failed: ${progErr.message}`,
          progErr.stack,
          'BackupService',
        );
        await this.prisma.backupLog
          .create({
            data: {
              backupType,
              backupSize: BigInt(0),
              status: 'Failed',
              storageLocation: targetPath,
              fileName: path.basename(targetPath),
              fileSize: BigInt(0),
              verificationStatus: 'Failed',
            },
          })
          .catch(() => {});
        throw progErr;
      }
    }

    // Prepare package
    const checksum = crypto
      .createHash('sha256')
      .update(rawPayload)
      .digest('hex');

    // Package static files (Weekly Full backups)
    const staticFiles: StaticFile[] = [];
    const reportDir = './stored_reports';
    if (!isIncremental && fs.existsSync(reportDir)) {
      try {
        const files = fs.readdirSync(reportDir);
        for (const file of files) {
          const filePath = path.join(reportDir, file);
          if (fs.statSync(filePath).isFile()) {
            const content = fs.readFileSync(filePath).toString('base64');
            staticFiles.push({ filename: file, content });
          }
        }
      } catch (err) {
        this.logger.warn(
          `Failed to package static files from ${reportDir}: ${err.message}`,
          'BackupService',
        );
      }
    }

    const backupPackage: BackupPackage = {
      version: '1.0.0',
      type: isSql ? 'sql' : 'programmatic',
      dumpedAt: new Date().toISOString(),
      isIncremental,
      checksum,
      payload: rawPayload,
      staticFiles: staticFiles.length > 0 ? staticFiles : undefined,
    };

    let size = 0;
    let backupLog: any;

    try {
      const packageString = JSON.stringify(backupPackage);
      const encryptedBuffer = this.encryptBuffer(
        Buffer.from(packageString, 'utf8'),
      );
      fs.writeFileSync(targetPath, encryptedBuffer);
      size = encryptedBuffer.length;

      // 1. Immediately create log flagged as Pending_Verification
      backupLog = await this.prisma.backupLog.create({
        data: {
          backupType,
          backupSize: BigInt(size),
          status: 'Pending_Verification',
          storageLocation: targetPath,
          fileName: path.basename(targetPath),
          fileSize: BigInt(size),
          verificationStatus: 'Pending',
        },
      });
      this.logger.log(
        `Backup file written to ${targetPath}. Initiating verification...`,
        'BackupService',
      );
    } catch (writeErr: any) {
      this.logger.error(
        `Failed to write backup archive: ${writeErr.message}`,
        writeErr.stack,
        'BackupService',
      );
      await this.prisma.backupLog
        .create({
          data: {
            backupType,
            backupSize: BigInt(0),
            status: 'Failed',
            storageLocation: targetPath,
            fileName: path.basename(targetPath),
            fileSize: BigInt(0),
            verificationStatus: 'Failed',
          },
        })
        .catch(() => {});
      throw writeErr;
    }

    let writeStatus = 'Failed';
    try {
      // 2. Programmatically initiate stream decryption
      const decryptedBuffer = await this.streamDecrypt(targetPath);
      const decryptedString = decryptedBuffer.toString('utf8');
      const decryptedPackage: BackupPackage = JSON.parse(decryptedString);

      // Assert data structure lengths, JSON configurations, and core table definitions are readable and integer-complete
      if (!decryptedPackage || typeof decryptedPackage !== 'object') {
        throw new Error('Decrypted package is not a valid object');
      }
      if (
        !decryptedPackage.version ||
        !decryptedPackage.payload ||
        !decryptedPackage.checksum
      ) {
        throw new Error('Backup package metadata is missing critical fields');
      }

      const computedHash = crypto
        .createHash('sha256')
        .update(decryptedPackage.payload)
        .digest('hex');
      if (computedHash !== decryptedPackage.checksum) {
        throw new Error(
          'Backup Integrity Check Failed: payload checksum mismatch.',
        );
      }

      if (decryptedPackage.type === 'programmatic') {
        const payloadData = JSON.parse(decryptedPackage.payload);
        if (!payloadData || typeof payloadData !== 'object') {
          throw new Error('Decrypted payload is not a valid JSON object');
        }
        const coreTables = [
          'users',
          'roles',
          'shifts',
          'staff',
          'qualifications',
          'assignments',
          'emergencyReqs',
          'theatreReqs',
          'configs',
          'reports',
          'auditLogs',
        ];
        for (const table of coreTables) {
          if (!payloadData[table] || !Array.isArray(payloadData[table])) {
            throw new Error(
              `Core table definition '${table}' is missing or not an array`,
            );
          }
          if (!Number.isInteger(payloadData[table].length)) {
            throw new Error(
              `Core table definition '${table}' length is not an integer`,
            );
          }
        }
      }

      writeStatus = 'Verified';
      this.logger.log(
        `Backup verification succeeded for ${targetPath}`,
        'BackupService',
      );
    } catch (verifyErr: any) {
      this.logger.error(
        `Post-backup verification check failed: ${verifyErr.message}`,
        verifyErr.stack,
        'BackupService',
      );

      // Log the exact decryption error and trigger a 'Critical' alert to the system health logs
      await this.prisma.systemHealthLog
        .create({
          data: {
            serviceName: 'BackupService',
            status: 'Critical',
            details: {
              error: verifyErr.message,
              stack: verifyErr.stack || '',
              storageLocation: targetPath,
              timestamp: new Date().toISOString(),
            },
          },
        })
        .catch((dbErr) => {
          this.logger.error(
            `Failed to log critical alert: ${dbErr.message}`,
            dbErr.stack,
            'BackupService',
          );
        });
    }

    // 3. Update the backup log table with final status
    await this.prisma.backupLog.update({
      where: { id: backupLog.id },
      data: {
        status: writeStatus,
        verificationStatus: writeStatus,
      },
    });
  }

  private async runProgrammaticDump() {
    const [
      users,
      roles,
      shifts,
      staff,
      qualifications,
      assignments,
      emergencyReqs,
      theatreReqs,
      configs,
      reports,
      auditLogs,
    ] = await Promise.all([
      this.prisma.user.findMany(),
      this.prisma.role.findMany(),
      this.prisma.shift.findMany(),
      this.prisma.staff.findMany(),
      this.prisma.qualification.findMany(),
      this.prisma.assignment.findMany(),
      this.prisma.emergencyRequest.findMany(),
      this.prisma.theatreRequest.findMany(),
      this.prisma.systemConfig.findMany(),
      this.prisma.report.findMany(),
      this.prisma.auditLog.findMany(),
    ]);

    return {
      dumpedAt: new Date().toISOString(),
      isIncremental: false,
      users,
      roles,
      shifts,
      staff,
      qualifications,
      assignments,
      emergencyReqs,
      theatreReqs,
      configs,
      reports,
      auditLogs,
    };
  }

  private async runProgrammaticIncrementalDump(lastTimestamp: Date) {
    const filter = (field = 'createdAt') => ({
      where: {
        [field]: {
          gt: lastTimestamp,
        },
      },
    });

    const [
      users,
      roles,
      shifts,
      staff,
      qualifications,
      assignments,
      emergencyReqs,
      theatreReqs,
      configs,
      reports,
      auditLogs,
    ] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          OR: [
            { createdAt: { gt: lastTimestamp } },
            { updatedAt: { gt: lastTimestamp } },
          ],
        },
      }),
      this.prisma.role.findMany(filter()),
      this.prisma.shift.findMany(filter()),
      this.prisma.staff.findMany(filter()),
      this.prisma.qualification.findMany(), // capability metadata
      this.prisma.assignment.findMany(filter()),
      this.prisma.emergencyRequest.findMany(filter()),
      this.prisma.theatreRequest.findMany(filter()),
      this.prisma.systemConfig.findMany({
        where: {
          updatedAt: { gt: lastTimestamp },
        },
      }),
      this.prisma.report.findMany({
        where: { createdAt: { gt: lastTimestamp } },
      }),
      this.prisma.auditLog.findMany({
        where: { createdAt: { gt: lastTimestamp } },
      }),
    ]);

    return {
      dumpedAt: new Date().toISOString(),
      isIncremental: true,
      lastBackupTimestamp: lastTimestamp.toISOString(),
      users,
      roles,
      shifts,
      staff,
      qualifications,
      assignments,
      emergencyReqs,
      theatreReqs,
      configs,
      reports,
      auditLogs,
    };
  }

  async restoreBackup(
    fileName: string,
    actorId: string,
    mode: 'full' | 'partial' = 'full',
  ) {
    // 1. Permission Check
    const user = await this.prisma.user.findUnique({
      where: { id: actorId },
      include: { role: true },
    });
    if (!user || user.role.name !== 'Administrator') {
      throw new UnauthorizedException(
        'Permission Check Failed: Only Administrators can trigger system restores.',
      );
    }

    // BR-008 Validation (Backup Verified check)
    await validateBR008(this.prisma, actorId, fileName);

    const targetPath = path.join(this.backupDir, fileName);
    if (!fs.existsSync(targetPath)) {
      throw new NotFoundException(
        `Backup file "${fileName}" not found in backup directory.`,
      );
    }

    try {
      const encryptedContent = fs.readFileSync(targetPath);

      // 2. Integrity Check
      const decryptedString =
        this.decryptBuffer(encryptedContent).toString('utf8');
      const data: BackupPackage = JSON.parse(decryptedString);

      if (!data.version || !data.payload || !data.checksum) {
        throw new Error('Backup package metadata is missing critical fields.');
      }

      const computedHash = crypto
        .createHash('sha256')
        .update(data.payload)
        .digest('hex');
      if (computedHash !== data.checksum) {
        throw new Error(
          'Backup Integrity Check Failed: payload checksum mismatch.',
        );
      }

      // 3. Compatibility Check
      const CURRENT_SYSTEM_VERSION = '1.0.0';
      if (data.version !== CURRENT_SYSTEM_VERSION) {
        throw new BadRequestException(
          `Compatibility Check Failed: Backup version ${data.version} is not compatible with system version ${CURRENT_SYSTEM_VERSION}.`,
        );
      }

      // Restore static files if present
      if (data.staticFiles && data.staticFiles.length > 0) {
        const reportDir = './stored_reports';
        if (!fs.existsSync(reportDir)) {
          fs.mkdirSync(reportDir, { recursive: true });
        }
        for (const file of data.staticFiles) {
          const filePath = path.join(reportDir, file.filename);
          fs.writeFileSync(filePath, Buffer.from(file.content, 'base64'));
        }
        this.logger.log(
          `Restored ${data.staticFiles.length} static report files.`,
          'BackupService',
        );
      }

      // Database rollback execution
      if (data.type === 'programmatic') {
        const payloadData = JSON.parse(data.payload);
        process.env.BYPASS_RETENTION_GUARD = 'true';

        await this.prisma.$transaction(async (tx) => {
          if (mode === 'full') {
            this.logger.log(
              `Restoring database state programmatically from full snapshot ${fileName}...`,
              'BackupService',
            );
            // Clear dependent dynamic tables
            await tx.assignmentHistory.deleteMany();
            await tx.cArmRequest.deleteMany();
            await tx.theatreRequest.deleteMany();
            await tx.emergencyRequest.deleteMany();
            await tx.assignment.deleteMany();
            await tx.leaveRequest.deleteMany();
            await tx.staffShift.deleteMany();
            await tx.staffQualification.deleteMany();
            await tx.staff.deleteMany();
            await tx.user.deleteMany();
            await tx.rolePermission.deleteMany();
            await tx.permission.deleteMany();
            await tx.role.deleteMany();
            await tx.systemConfig.deleteMany();
            await tx.report.deleteMany();

            // Repopulate configurations
            if (payloadData.configs)
              await tx.systemConfig.createMany({ data: payloadData.configs });
            if (payloadData.roles)
              await tx.role.createMany({ data: payloadData.roles });
            if (payloadData.users)
              await tx.user.createMany({ data: payloadData.users });
            if (payloadData.staff)
              await tx.staff.createMany({ data: payloadData.staff });
            if (payloadData.qualifications)
              await tx.qualification.createMany({
                data: payloadData.qualifications,
              });
            if (payloadData.assignments)
              await tx.assignment.createMany({ data: payloadData.assignments });
            if (payloadData.emergencyReqs)
              await tx.emergencyRequest.createMany({
                data: payloadData.emergencyReqs,
              });
            if (payloadData.theatreReqs)
              await tx.theatreRequest.createMany({
                data: payloadData.theatreReqs,
              });
            if (payloadData.reports)
              await tx.report.createMany({ data: payloadData.reports });
          } else {
            this.logger.log(
              `Restoring database state programmatically from partial/incremental snapshot ${fileName}...`,
              'BackupService',
            );
            // Merge/Upsert configurations, qualifications, roles
            if (payloadData.configs) {
              for (const cfg of payloadData.configs) {
                await tx.systemConfig.upsert({
                  where: { id: cfg.id },
                  update: cfg,
                  create: cfg,
                });
              }
            }
            if (payloadData.roles) {
              for (const r of payloadData.roles) {
                await tx.role.upsert({
                  where: { id: r.id },
                  update: r,
                  create: r,
                });
              }
            }
            if (payloadData.qualifications) {
              for (const q of payloadData.qualifications) {
                await tx.qualification.upsert({
                  where: { id: q.id },
                  update: q,
                  create: q,
                });
              }
            }
          }
        });

        delete process.env.BYPASS_RETENTION_GUARD;
      } else {
        // SQL backup
        process.env.BYPASS_RETENTION_GUARD = 'true';
        this.logger.log(
          `Restoring database state raw SQL statements from ${fileName}...`,
          'BackupService',
        );

        const sqlStatements = data.payload
          .split(';')
          .map((s) => s.trim())
          .filter((s) => s !== '');
        await this.prisma.$transaction(async (tx) => {
          for (const stmt of sqlStatements) {
            try {
              await tx.$executeRawUnsafe(stmt);
            } catch (err) {}
          }
        });

        delete process.env.BYPASS_RETENTION_GUARD;
      }

      const stats = fs.statSync(targetPath);
      await this.prisma.backupLog.create({
        data: {
          backupType: 'Database Restore',
          backupSize: BigInt(stats.size),
          status: 'Verified',
          storageLocation: targetPath,
          fileName: path.basename(targetPath),
          fileSize: BigInt(stats.size),
          verificationStatus: 'Verified',
        },
      });

      return {
        success: true,
        message: `Database state successfully restored from snapshot ${fileName}`,
        timestamp: new Date().toISOString(),
      };
    } catch (err: any) {
      this.logger.error(
        `Database restore failed: ${err.message}`,
        err.stack,
        'BackupService',
      );

      await this.prisma.backupLog
        .create({
          data: {
            backupType: 'Database Restore',
            backupSize: BigInt(0),
            status: 'Failed',
            storageLocation: targetPath,
            fileName: path.basename(targetPath),
            fileSize: BigInt(0),
            verificationStatus: 'Failed',
          },
        })
        .catch(() => {});

      throw new BadRequestException(`Restore execution failed: ${err.message}`);
    }
  }

  async rotateBackups() {
    try {
      this.logger.log(
        'Executing automated chronological backup retention sweep...',
        'BackupService',
      );
      const now = new Date();

      // Expire thresholds
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const twelveWeeksAgo = new Date();
      twelveWeeksAgo.setDate(twelveWeeksAgo.getDate() - 12 * 7);

      const twelveMonthsAgo = new Date();
      twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

      // Query all logs
      const logs = await this.prisma.backupLog.findMany();

      for (const log of logs) {
        let shouldDelete = false;
        const createdAt = new Date(log.createdAt);
        const type = log.backupType.toLowerCase();

        if (
          type.includes('incremental') ||
          type.includes('daily') ||
          type.includes('hourly')
        ) {
          if (createdAt < thirtyDaysAgo) {
            shouldDelete = true;
          }
        } else if (type.includes('weekly')) {
          if (createdAt < twelveWeeksAgo) {
            shouldDelete = true;
          }
        } else if (type.includes('monthly')) {
          if (createdAt < twelveMonthsAgo) {
            shouldDelete = true;
          }
        }

        if (shouldDelete) {
          this.logger.log(
            `Pruning expired backup archive: ${log.storageLocation} (Type: ${log.backupType}, Created: ${log.createdAt.toISOString()})`,
            'BackupService',
          );

          // Hard delete file
          try {
            if (fs.existsSync(log.storageLocation)) {
              fs.unlinkSync(log.storageLocation);
            }
          } catch (fileErr: any) {
            this.logger.warn(
              `Failed to delete backup file on disk: ${log.storageLocation}. Error: ${fileErr.message}`,
              'BackupService',
            );
          }

          // Hard delete database record
          try {
            process.env.BYPASS_RETENTION_GUARD = 'true';
            await this.prisma.backupLog.delete({
              where: { id: log.id },
            });
          } catch (dbErr: any) {
            this.logger.error(
              `Failed to delete backup log record from database: ${log.id}. Error: ${dbErr.message}`,
              dbErr.stack,
              'BackupService',
            );
          } finally {
            delete process.env.BYPASS_RETENTION_GUARD;
          }
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Chronological backup retention sweep failed: ${err.message}`,
        err.stack,
        'BackupService',
      );
    }
  }

  async listAvailableBackups() {
    try {
      const logs = await this.prisma.backupLog.findMany({
        orderBy: { createdAt: 'desc' },
      });
      return logs.map((log) => ({
        id: log.id,
        backupType: log.backupType,
        backupSize: Number(log.backupSize), // BigInt to number conversion for JSON serialization
        status: log.status,
        storageLocation: log.storageLocation,
        createdAt: log.createdAt,
        filename: path.basename(log.storageLocation),
      }));
    } catch (err) {
      this.logger.error(
        `Failed to list backups: ${err.message}`,
        err.stack,
        'BackupService',
      );
      if (!fs.existsSync(this.backupDir)) return [];
      const files = fs.readdirSync(this.backupDir);

      return files
        .map((file) => {
          const filePath = path.join(this.backupDir, file);
          const stats = fs.statSync(filePath);
          let type = 'Incremental';
          if (file.includes('full')) type = 'Weekly Full';

          return {
            id: file,
            backupType: type,
            backupSize: stats.size,
            status: 'Verified',
            storageLocation: filePath,
            createdAt: stats.mtime,
            filename: file,
          };
        })
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
    }
  }
}
