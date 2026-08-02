import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { performance } from 'perf_hooks';

export class EnterpriseDataRetentionException extends Error {
  constructor(entityName: string) {
    super(
      `Absolute Data Retention Policy Violation: Hard delete operations against '${entityName}' are strictly prohibited to protect historical records from data loss.`,
    );
    this.name = 'EnterpriseDataRetentionException';
  }
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private prisma: any;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    const pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    pool.on('error', (err) => {
      console.warn(
        '[Database Pool] Unexpected error on idle client:',
        err.message || err,
      );
    });
    const adapter = new PrismaPg(pool);
    super({ adapter });

    const baseClient = new PrismaClient({ adapter });
    const retentionEntities = [
      'AuditLog',
      'AssignmentHistory',
      'Report',
      'AnalyticsDailySummary',
      'AnalyticsAggregate',
    ];

    this.prisma = baseClient.$extends({
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }) {
            if (
              retentionEntities.includes(model) &&
              ['delete', 'deleteMany'].includes(operation)
            ) {
              if (process.env.BYPASS_RETENTION_GUARD !== 'true') {
                throw new EnterpriseDataRetentionException(model);
              }
            }

            const startTime = performance.now();
            let attempts = 3;
            let lastError;
            while (attempts > 0) {
              try {
                const res = await query(args);
                const duration = performance.now() - startTime;
                if (duration > 200 && model !== 'SystemHealthLog') {
                  baseClient.systemHealthLog
                    .create({
                      data: {
                        serviceName: 'DatabaseQuery',
                        status: 'Warning',
                        details: {
                          model,
                          operation,
                          durationMs: parseFloat(duration.toFixed(3)),
                          reason: 'High query latency detected.',
                        },
                      },
                    })
                    .catch(() => {});
                }
                return res;
              } catch (err: any) {
                lastError = err;
                const isTransient =
                  err.message?.includes('connection') ||
                  err.message?.includes('closed') ||
                  err.message?.includes('Pool') ||
                  err.code === 'P2028' ||
                  err.message?.includes('timeout') ||
                  err.message?.includes('broken pipe') ||
                  err.message?.includes('Connection lost') ||
                  err.message?.includes('read ETIMEDOUT') ||
                  err.message?.includes('ECONNRESET');

                if (isTransient && attempts > 1) {
                  attempts--;
                  console.warn(
                    `[Database Query Retry] Transient database error detected. Retrying query (${attempts} attempts remaining). Error: ${err.message}`,
                  );
                  await new Promise((resolve) => setTimeout(resolve, 100));
                  continue;
                }
                throw err;
              }
            }
            throw lastError;
          },
        },
      },
    });

    return new Proxy(this, {
      get(target, prop, receiver) {
        if (
          prop === 'onModuleInit' ||
          prop === 'verifyPartitioningReadiness' ||
          prop === 'createBiViews' ||
          prop === 'prisma'
        ) {
          const value = Reflect.get(target, prop, receiver);
          if (typeof value === 'function') {
            return (value as any).bind(receiver);
          }
          return value;
        }
        if (prop === '$transaction') {
          return async function (arg1: any, arg2: any) {
            let attempts = 3;
            let lastError;
            while (attempts > 0) {
              try {
                const txMethod = Reflect.get(target.prisma, '$transaction');
                return await txMethod.call(target.prisma, arg1, arg2);
              } catch (err: any) {
                lastError = err;
                const isTransient =
                  err.message?.includes('connection') ||
                  err.message?.includes('closed') ||
                  err.message?.includes('Pool') ||
                  err.code === 'P2028' ||
                  err.message?.includes('timeout') ||
                  err.message?.includes('broken pipe') ||
                  err.message?.includes('Connection lost') ||
                  err.message?.includes('read ETIMEDOUT') ||
                  err.message?.includes('ECONNRESET');

                if (isTransient && attempts > 1) {
                  attempts--;
                  console.warn(
                    `[Database Transaction Retry] Transient error in transaction. Retrying transaction (${attempts} attempts remaining). Error: ${err.message}`,
                  );
                  await new Promise((resolve) => setTimeout(resolve, 100));
                  continue;
                }
                throw err;
              }
            }
            throw lastError;
          }.bind(receiver);
        }
        if (target.prisma && prop in target.prisma) {
          const value = Reflect.get(target.prisma, prop);
          if (typeof value === 'function') {
            return value.bind(target.prisma);
          }
          return value;
        }
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === 'function') {
          return (value as any).bind(receiver);
        }
        return value;
      },
    });
  }

  async onModuleInit() {
    let retries = 10;
    while (retries > 0) {
      try {
        await (this as any).$connect();
        console.log('Successfully connected to the database.');

        // Partitioning hooks: verify readiness of high-volume tables
        await this.verifyPartitioningReadiness();
        // BI views creation hook
        await this.createBiViews();
        return;
      } catch (err: any) {
        retries--;
        console.warn(
          `[Database Connection] Attempt failed. Retrying in 2 seconds... (${retries} retries remaining). Error:`,
          err.message || err,
        );
        if (retries === 0) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  }

  private async verifyPartitioningReadiness() {
    const targetTables = [
      'audit_logs',
      'notifications',
      'assignment_history',
      'analytics_daily_summary',
      'analytics_aggregates',
    ];
    try {
      const result: any[] = await (this as any).$queryRawUnsafe(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
          AND table_name IN ('audit_logs', 'notifications', 'assignment_history', 'analytics_daily_summary', 'analytics_aggregates')
      `);

      const existingTables = result.map((r: any) => r.table_name);
      for (const table of targetTables) {
        if (existingTables.includes(table)) {
          console.log(
            `[Partitioning Hook] Table '${table}' is structurally ready for partitioning.`,
          );
        } else {
          console.warn(
            `[Partitioning Hook] Table '${table}' is not found in public schema.`,
          );
        }
      }
    } catch (err: any) {
      console.error(
        `[Partitioning Hook] Failed to verify partitioning readiness: ${err.message || err}`,
      );
    }
  }

  private async createBiViews() {
    try {
      await (this as any).$executeRawUnsafe(`
        CREATE OR REPLACE VIEW v_bi_workforce AS
        SELECT 
          s.id AS staff_id,
          s.first_name,
          s.last_name,
          s.employee_number,
          s.email,
          s.mobile_number,
          s.status,
          s.availability,
          s.department_id,
          d.name AS department_name
        FROM staff_members s
        LEFT JOIN departments d ON s.department_id = d.id;
      `);

      await (this as any).$executeRawUnsafe(`
        CREATE OR REPLACE VIEW v_bi_assignments AS
        SELECT
          a.id AS assignment_id,
          a.assignment_type,
          a.status,
          a.priority,
          a.created_at,
          a.completed_at,
          a.in_progress_at,
          a.assignment_time,
          a.acceptance_time,
          a.completion_time,
          a.assigned_staff_id,
          s.first_name AS staff_first_name,
          s.last_name AS staff_last_name,
          a.created_by
        FROM assignments a
        LEFT JOIN staff_members s ON a.assigned_staff_id = s.id;
      `);

      await (this as any).$executeRawUnsafe(`
        CREATE OR REPLACE VIEW v_bi_emergency AS
        SELECT
          er.id AS emergency_request_id,
          er.patient_identifier,
          er.urgency_level,
          er.status,
          er.created_at,
          er.request_type,
          er.priority,
          er.requested_modality,
          er.assignment_id,
          a.assigned_staff_id,
          s.first_name AS staff_first_name,
          s.last_name AS staff_last_name
        FROM emergency_requests er
        LEFT JOIN assignments a ON er.assignment_id = a.id
        LEFT JOIN staff_members s ON a.assigned_staff_id = s.id;
      `);

      await (this as any).$executeRawUnsafe(`
        CREATE OR REPLACE VIEW v_bi_theatre AS
        SELECT
          tr.id AS theatre_request_id,
          tr.procedure_name,
          tr.theatre_room,
          tr.scheduled_datetime,
          tr.status,
          tr.c_arm_required,
          tr.patient_id,
          tr.location,
          tr.modality,
          tr.duration_minutes,
          tr.assignment_id,
          a.assigned_staff_id,
          s.first_name AS staff_first_name,
          s.last_name AS staff_last_name
        FROM theatre_requests tr
        LEFT JOIN assignments a ON tr.assignment_id = a.id
        LEFT JOIN staff_members s ON a.assigned_staff_id = s.id;
      `);
      console.log(
        '[BI Readiness] Flat database read views initialized successfully.',
      );
    } catch (err: any) {
      console.error(
        `[BI Readiness] Failed to initialize database views: ${err.message || err}`,
      );
    }
  }
}
