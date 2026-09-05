import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from './notification.service';
import { RouterService } from '../router/router.service';

@Injectable()
export class NotificationEscalationWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationEscalationWorker.name);
  private intervalId: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
    @Inject(forwardRef(() => RouterService))
    private readonly routerService: RouterService,
  ) {}

  onModuleInit() {
    this.logger.log(
      'Notification Escalation Worker initialized. Sweeping every 10 seconds.',
    );
    this.intervalId = setInterval(() => this.sweepEscalations(), 10000);
  }

  onModuleDestroy() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }

  async sweepEscalations() {
    try {
      const now = new Date();

      // Load configurations for reminder intervals (dynamic fallback to 5, 10, 15)
      const config1 = await this.prisma.systemConfig.findFirst({
        where: { configKey: 'REMINDER_INTERVAL_1' },
      });
      const config2 = await this.prisma.systemConfig.findFirst({
        where: { configKey: 'REMINDER_INTERVAL_2' },
      });
      const config3 = await this.prisma.systemConfig.findFirst({
        where: { configKey: 'REMINDER_INTERVAL_3' },
      });

      const interval1 = config1
        ? parseInt(config1.configValue || config1.value || '5', 10)
        : 5;
      const interval2 = config2
        ? parseInt(config2.configValue || config2.value || '10', 10)
        : 10;
      const interval3 = config3
        ? parseInt(config3.configValue || config3.value || '15', 10)
        : 15;

      // Find active primary notifications where status sits at 'Sent' or 'Delivered' and has a bound userId
      // Exclude non-clinical escalation event types to prevent infinite escalation cascades
      const pendingNotifications = await this.prisma.notification.findMany({
        where: {
          status: { in: ['Sent', 'Delivered'] },
          userId: { not: null },
          eventType: {
            notIn: [
              'SUPERVISOR_ESCALATION',
              'USER_REMINDER_LEVEL_1',
              'USER_REMINDER_LEVEL_2',
              'LEAVE_REQUESTED',
              'LEAVE_APPROVED',
              'LEAVE_REJECTED',
              'LEAVE_IN_REVIEW',
              'SHIFT_REMINDER',
              'SYSTEM_TEST',
            ],
          },
        },
        take: 50,
      });

      for (const notif of pendingNotifications) {
        if (!notif.userId) continue;

        const elapsedMs = now.getTime() - notif.sentAt.getTime();
        const elapsedMins = elapsedMs / (1000 * 60);

        // Check if this notification is for a Critical priority emergency request
        let isCriticalEmergency = false;
        let assignmentId: string | null = null;
        if (notif.payload) {
          try {
            const parsed = JSON.parse(notif.payload);
            assignmentId =
              parsed.data?.assignmentId ||
              parsed.assignmentId ||
              parsed.entityId ||
              null;
          } catch (e) {}
        }

        if (assignmentId) {
          try {
            const assignment = await this.prisma.assignment.findUnique({
              where: { id: assignmentId },
              include: { emergencyRequest: true },
            });

            // If assignment no longer exists or is no longer active, resolve notification status
            if (!assignment || !['Sent', 'Assigned'].includes(assignment.status)) {
              try {
                await this.prisma.notification.update({
                  where: { id: notif.id },
                  data: { status: 'Acknowledged' },
                });
              } catch {}
              continue;
            }

            if (assignment?.emergencyRequest) {
              const priority = assignment.emergencyRequest.priority;
              const triage = assignment.emergencyRequest.triagePriority;
              if (priority === 'Critical' || triage === 1) {
                isCriticalEmergency = true;
              }
            }
          } catch (e) {}
        }

        const limit3 = isCriticalEmergency ? 5.0 : interval3;
        const limit2 = isCriticalEmergency ? 3.33 : interval2;
        const limit1 = isCriticalEmergency ? 1.67 : interval1;

        // Level 3 Escalation (>= 5 minutes for Critical, 15 minutes for standard)
        if (elapsedMins >= limit3) {
          const hasLevel3 = await this.prisma.escalationTracking.findFirst({
            where: { notificationId: notif.id, escalationLevel: 3 },
          });

          if (!hasLevel3) {
            this.logger.warn(
              `[Escalation Level 3] Notification ${notif.id} breached ${limit3}m SLA threshold. Escalating...`,
            );

            // 1. Create EscalationTracking record
            await this.prisma.escalationTracking.create({
              data: {
                notificationId: notif.id,
                escalationLevel: 3,
                targetUserId: notif.userId,
                timestamp: now,
              },
            });

            // 2. Lock notification state to 'Escalated' in database
            try {
              await this.prisma.notification.update({
                where: { id: notif.id },
                data: { status: 'Escalated', deliveryStatus: 'Escalated' },
              });
            } catch {}

            // 3. Resolve department and supervisors
            const staff = await this.prisma.staff.findFirst({
              where: { userId: notif.userId },
            });
            const departmentId = staff?.departmentId;

            const supervisors = await this.prisma.user.findMany({
              where: {
                isActive: true,
                role: { name: 'Supervisor' },
                ...(departmentId
                  ? { staff: { departmentId, isActive: true } }
                  : {}),
              },
            });

            const targetSupervisors =
              supervisors.length > 0
                ? supervisors
                : await this.prisma.user.findMany({
                    where: { isActive: true, role: { name: 'Supervisor' } },
                  });

            // 4. Notify Supervisors and log NotificationEscalation
            for (const supervisor of targetSupervisors) {
              await this.prisma.notificationEscalation
                .create({
                  data: {
                    notificationId: notif.id,
                    escalationLevel: 3,
                    escalatedTo: supervisor.id,
                    escalatedAt: now,
                  },
                })
                .catch(() => {});

              await this.notificationService.queueAlert(
                'SUPERVISOR_ESCALATION',
                supervisor.id,
                'URGENT SLA BREACH: Clinician Unresponsive',
                `Technologist ${staff?.firstName || ''} ${staff?.lastName || ''} failed to respond to case notification ${notif.id} within ${limit3} minutes.`,
                { notificationId: notif.id, targetUserId: notif.userId },
              );
            }

            // 5. Invoke RouterService.reassign
            let targetAssignmentId = assignmentId;
            if (!targetAssignmentId && staff) {
              const activeAssignment = await this.prisma.assignment.findFirst({
                where: {
                  assignedStaffId: staff.id,
                  status: { in: ['Sent', 'Assigned'] },
                },
              });
              if (activeAssignment) {
                targetAssignmentId = activeAssignment.id;
              }
            }

            if (targetAssignmentId) {
              try {
                await this.routerService.reassign(
                  targetAssignmentId,
                  notif.userId,
                  `SLA Breach: ${limit3}-minute response timeout`,
                );
              } catch (err: any) {
                this.logger.error(
                  `Failed to execute auto-reassignment for assignment ${targetAssignmentId}: ${err.message}`,
                );
              }
            }
          }
        }
        // Level 2 Escalation (>= 3.33m for Critical, 10m for standard)
        else if (elapsedMins >= limit2) {
          const hasLevel2 = await this.prisma.escalationTracking.findFirst({
            where: { notificationId: notif.id, escalationLevel: 2 },
          });

          if (!hasLevel2) {
            this.logger.log(
              `[Escalation Level 2] Dispatching Urgent User Reminder for notification ${notif.id}`,
            );

            await this.prisma.escalationTracking.create({
              data: {
                notificationId: notif.id,
                escalationLevel: 2,
                targetUserId: notif.userId,
                timestamp: now,
              },
            });

            await this.notificationService.queueAlert(
              'USER_REMINDER_LEVEL_2',
              notif.userId,
              'URGENT REMINDER: Action Required Immediately!',
              `Urgent alert: You have a pending clinical assignment. Please review and acknowledge immediately.`,
              { parentNotificationId: notif.id },
            );
          }
        }
        // Level 1 Escalation (>= 1.67m for Critical, 5m for standard)
        else if (elapsedMins >= limit1) {
          const hasLevel1 = await this.prisma.escalationTracking.findFirst({
            where: { notificationId: notif.id, escalationLevel: 1 },
          });

          if (!hasLevel1) {
            this.logger.log(
              `[Escalation Level 1] Dispatching User Reminder for notification ${notif.id}`,
            );

            await this.prisma.escalationTracking.create({
              data: {
                notificationId: notif.id,
                escalationLevel: 1,
                targetUserId: notif.userId,
                timestamp: now,
              },
            });

            await this.notificationService.queueAlert(
              'USER_REMINDER_LEVEL_1',
              notif.userId,
              'Reminder: Pending Case Assignment',
              `You have a pending clinical assignment. Please review and acknowledge.`,
              { parentNotificationId: notif.id },
            );
          }
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Error sweeping notifications for escalations: ${err.message || err}`,
        err.stack,
      );
    }
  }
}
