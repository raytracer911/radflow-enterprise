import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from './notification.service';
import { AppGateway } from '../websocket/app.gateway';

@Injectable()
export class CarmCountdownWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CarmCountdownWorker.name);
  private intervalId: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
    private readonly gateway: AppGateway,
  ) {}

  onModuleInit() {
    this.logger.log(
      'C-Arm Incision Countdown Worker initialized. Sweeping every 15 seconds.',
    );
    this.intervalId = setInterval(() => this.sweepCarmCountdowns(), 15000);
  }

  onModuleDestroy() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }

  private async isNotificationSent(
    userId: string,
    type: string,
    requestId: string,
  ): Promise<boolean> {
    const count = await this.prisma.notification.count({
      where: {
        userId,
        notificationType: type,
        payload: {
          contains: requestId,
        },
      },
    });
    return count > 0;
  }

  async sweepCarmCountdowns() {
    try {
      const now = new Date();

      // --- 1. THEATRE CASES PRE-OP REMINDERS (24h, 1h, 30m) ---
      const activeTheatreRequests = await this.prisma.theatreRequest.findMany({
        where: {
          status: { in: ['Scheduled', 'Assigned', 'Confirmed'] },
        },
        include: {
          assignment: {
            include: {
              staff: true,
            },
          },
        },
      });

      for (const req of activeTheatreRequests) {
        const staff = req.assignment?.staff;
        if (!staff || !staff.userId) continue;

        const incisionTime = req.scheduledDatetime || req.scheduledTime;
        if (!incisionTime) continue;

        const timeDiff = incisionTime.getTime() - now.getTime();

        // 60 Minutes (Math.abs(timeDiff - 60 * 60 * 1000) <= 5 * 60 * 1000)
        if (Math.abs(timeDiff - 60 * 60 * 1000) <= 5 * 60 * 1000) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'THEATRE_PREOP_60M',
            req.id,
          );
          if (!sent) {
            await this.notificationService.queueAlert(
              'THEATRE_PREOP_60M',
              staff.userId,
              'Upcoming Surgery Reminder (60m)',
              `Your scheduled surgery ${req.procedureName} in Theatre Room ${req.theatreRoom} is starting in 1 hour.`,
              { theatreRequestId: req.id },
            );
          }
        }

        // 30 Minutes (Math.abs(timeDiff - 30 * 60 * 1000) <= 5 * 60 * 1000)
        if (Math.abs(timeDiff - 30 * 60 * 1000) <= 5 * 60 * 1000) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'THEATRE_PREOP_30M',
            req.id,
          );
          if (!sent) {
            await this.notificationService.queueAlert(
              'THEATRE_PREOP_30M',
              staff.userId,
              'Upcoming Surgery Reminder (30m)',
              `Your scheduled surgery ${req.procedureName} in Theatre Room ${req.theatreRoom} is starting in 30 minutes. C-Arm check required.`,
              { theatreRequestId: req.id },
            );
          }
        }

        // 15 Minutes (Math.abs(timeDiff - 15 * 60 * 1000) <= 5 * 60 * 1000)
        if (Math.abs(timeDiff - 15 * 60 * 1000) <= 5 * 60 * 1000) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'THEATRE_PREOP_15M',
            req.id,
          );
          if (!sent) {
            await this.notificationService.queueAlert(
              'THEATRE_PREOP_15M',
              staff.userId,
              'Upcoming Surgery Urgent (15m)',
              `URGENT: Your scheduled surgery ${req.procedureName} in Theatre Room ${req.theatreRoom} is starting in 15 minutes.`,
              { theatreRequestId: req.id },
            );
          }
        }
      }

      // --- 2. C-ARM EQUIPMENT PRE-OP REMINDERS (60m, 30m, 15m) ---
      const activeCarmRequests = await this.prisma.cArmRequest.findMany({
        where: {
          status: { in: ['Created', 'Assigned', 'Confirmed'] },
        },
        include: {
          assignedStaff: true,
          theatreRequest: {
            include: {
              assignment: {
                include: {
                  staff: true,
                },
              },
            },
          },
        },
      });

      for (const cArmReq of activeCarmRequests) {
        const staff =
          cArmReq.assignedStaff || cArmReq.theatreRequest?.assignment?.staff;
        if (!staff || !staff.userId) continue;

        const incisionTime =
          cArmReq.scheduledIncisionTime || cArmReq.scheduledDatetime;
        if (!incisionTime) continue;

        const timeDiff = incisionTime.getTime() - now.getTime();

        // 60 Minutes (Math.abs(timeDiff - 60m) <= 5 minutes)
        if (Math.abs(timeDiff - 60 * 60 * 1000) <= 5 * 60 * 1000) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'CARM_PREOP_60M',
            cArmReq.id,
          );
          if (!sent) {
            await this.notificationService.queueAlert(
              'CARM_PREOP_60M',
              staff.userId,
              'C-Arm Setup Reminder (60m)',
              `Please prepare the C-Arm device for Theatre Room ${cArmReq.theatreRoomId} starting in 1 hour.`,
              { cArmRequestId: cArmReq.id },
            );
          }
        }

        // 30 Minutes (Math.abs(timeDiff - 30m) <= 5 minutes)
        if (Math.abs(timeDiff - 30 * 60 * 1000) <= 5 * 60 * 1000) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'CARM_PREOP_30M',
            cArmReq.id,
          );
          if (!sent) {
            await this.notificationService.queueAlert(
              'CARM_PREOP_30M',
              staff.userId,
              'C-Arm Setup Reminder (30m)',
              `Please deploy the C-Arm device to Theatre Room ${cArmReq.theatreRoomId} in 30 minutes.`,
              { cArmRequestId: cArmReq.id },
            );
          }
        }

        // 15 Minutes (Math.abs(timeDiff - 15m) <= 5 minutes)
        if (Math.abs(timeDiff - 15 * 60 * 1000) <= 5 * 60 * 1000) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'CARM_PREOP_15M',
            cArmReq.id,
          );
          if (!sent) {
            await this.notificationService.queueAlert(
              'CARM_PREOP_15M',
              staff.userId,
              'C-Arm Setup Urgent (15m)',
              `URGENT: C-Arm device must be positioned in Theatre Room ${cArmReq.theatreRoomId} in 15 minutes.`,
              { cArmRequestId: cArmReq.id },
            );
          }
        }
      }

      // --- 3. LEGACY URGENT WARNING TRIGGER (30 minutes target, if not deployed, fire warning) ---
      const warningTargetTime = new Date(now.getTime() + 30 * 60 * 1000);
      const pendingCarmRequests = await this.prisma.cArmRequest.findMany({
        where: {
          equipmentStatus: { not: 'Deployed' },
          countdownAlertFired: false,
          scheduledIncisionTime: {
            lte: warningTargetTime,
            gte: now,
          },
        },
        include: {
          theatreRequest: {
            include: {
              assignment: {
                include: {
                  staff: true,
                },
              },
            },
          },
        },
      });

      for (const cArmReq of pendingCarmRequests) {
        const theatreReq = cArmReq.theatreRequest;
        if (theatreReq && theatreReq.assignment?.staff) {
          const staff = theatreReq.assignment.staff;
          if (staff.userId) {
            this.logger.warn(
              `[C-Arm Countdown Worker] C-Arm requested for Theatre Room ${cArmReq.theatreRoomId} incision at ${cArmReq.scheduledIncisionTime} is not Deployed (Status: ${cArmReq.equipmentStatus}). Dispatching warning alert to user: ${staff.userId}...`,
            );

            await this.notificationService.queueAlert(
              'CARM_COUNTDOWN_WARNING',
              staff.userId,
              'URGENT: Deploy C-Arm Asset!',
              `The surgical case for Patient ${theatreReq.patientId} is scheduled in 30 minutes at Room ${cArmReq.theatreRoomId}. The C-Arm machine is currently ${cArmReq.equipmentStatus} and must be deployed immediately.`,
              {
                cArmRequestId: cArmReq.id,
                theatreRequestId: theatreReq.id,
              },
            );
          }

          await this.prisma.cArmRequest.update({
            where: { id: cArmReq.id },
            data: { countdownAlertFired: true },
          });
        }
      }

      // --- 4. THEATRE SLA ESCALATION SWEEP (ignored past 30m of start time) ---
      const ignoredTheatreRequests = await this.prisma.theatreRequest.findMany({
        where: {
          status: { in: ['Scheduled', 'Assigned', 'Sent', 'Draft', 'Pending'] },
        },
      });

      for (const req of ignoredTheatreRequests) {
        const incisionTime = req.scheduledDatetime || req.scheduledTime;
        if (!incisionTime) continue;

        const timeDiff = now.getTime() - incisionTime.getTime();
        // Ignored past 30 minutes of start time
        if (timeDiff >= 30 * 60 * 1000) {
          const sent = await this.prisma.notification.count({
            where: {
              notificationType: 'THEATRE_SLA_ESCALATION',
              payload: { contains: req.id },
            },
          });

          if (sent === 0) {
            this.logger.warn(
              `[Theatre SLA Escalation] Theatre Request ${req.id} ignored past 30m of start time. Escalating...`,
            );

            // Fetch supervisors
            const supervisors = await this.prisma.user.findMany({
              where: {
                isActive: true,
                role: { name: 'Supervisor' },
              },
            });

            for (const supervisor of supervisors) {
              await this.notificationService
                .queueAlert(
                  'THEATRE_SLA_ESCALATION',
                  supervisor.id,
                  'THEATRE SLA BREACH: Case Ignored',
                  `Theatre case "${req.procedureName}" in Room ${req.theatreRoom} scheduled for ${incisionTime.toLocaleTimeString()} has been ignored for over 30 minutes.`,
                  { theatreRequestId: req.id },
                )
                .catch(() => {});
            }

            this.gateway.broadcast('theatre_escalation', {
              theatreRequestId: req.id,
              procedureName: req.procedureName,
              theatreRoom: req.theatreRoom,
              scheduledTime: incisionTime.toISOString(),
            });
          }
        }
      }

      // --- 5. C-ARM SLA ESCALATION SWEEP (ignored/not deployed 15m before incision) ---
      const ignoredCarmRequests = await this.prisma.cArmRequest.findMany({
        where: {
          equipmentStatus: { not: 'Deployed' },
        },
        include: {
          theatreRequest: true,
        },
      });

      for (const cArmReq of ignoredCarmRequests) {
        const incisionTime =
          cArmReq.scheduledIncisionTime || cArmReq.scheduledDatetime;
        if (!incisionTime) continue;

        const timeDiff = incisionTime.getTime() - now.getTime();
        // Ignored/not deployed 15m before incision (starting in <= 15 minutes, or already in the past)
        if (timeDiff <= 15 * 60 * 1000) {
          const sent = await this.prisma.notification.count({
            where: {
              notificationType: 'CARM_SLA_ESCALATION',
              payload: { contains: cArmReq.id },
            },
          });

          if (sent === 0) {
            this.logger.warn(
              `[C-Arm SLA Escalation] C-Arm Request ${cArmReq.id} not deployed 15m before incision. Escalating...`,
            );

            // Fetch supervisors
            const supervisors = await this.prisma.user.findMany({
              where: {
                isActive: true,
                role: { name: 'Supervisor' },
              },
            });

            for (const supervisor of supervisors) {
              await this.notificationService
                .queueAlert(
                  'CARM_SLA_ESCALATION',
                  supervisor.id,
                  'C-ARM SLA BREACH: Asset Not Deployed',
                  `C-Arm device for Theatre Room ${cArmReq.theatreRoomId} scheduled for incision at ${incisionTime.toLocaleTimeString()} has not been deployed.`,
                  { cArmRequestId: cArmReq.id },
                )
                .catch(() => {});
            }

            this.gateway.broadcast('carm_escalation', {
              cArmRequestId: cArmReq.id,
              theatreRoomId: cArmReq.theatreRoomId,
              scheduledIncisionTime: incisionTime.toISOString(),
            });
          }
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Error sweeping C-Arm countdowns: ${err.message || err}`,
      );
    }
  }
}
