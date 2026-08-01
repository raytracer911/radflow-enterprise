import { Injectable } from '@nestjs/common';
import { StateMachine } from './state-machine';

// Types for State Machines
export type AssignmentState =
  | 'Created'
  | 'Sent'
  | 'Assigned'
  | 'Accepted'
  | 'In Progress'
  | 'Completed'
  | 'Rejected'
  | 'Cancelled';
export type EmergencyState =
  | 'Pending'
  | 'Created'
  | 'Sent'
  | 'Assigned'
  | 'Accepted'
  | 'In Progress'
  | 'Completed'
  | 'Closed'
  | 'Cancelled'
  | 'Unassigned_Escalated';
export type TheatreState =
  | 'Pending'
  | 'Scheduled'
  | 'Sent'
  | 'Assigned'
  | 'Confirmed'
  | 'Accepted'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled'
  | 'Unassigned_Escalated';
export type CArmState =
  | 'Created'
  | 'Assigned'
  | 'Confirmed'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled';
export type LeaveState =
  | 'Submitted'
  | 'Pending'
  | 'Pending Review'
  | 'Approved'
  | 'Rejected'
  | 'Cancelled';
export type NotificationState =
  | 'Created'
  | 'Sent'
  | 'Delivered'
  | 'Viewed'
  | 'Acknowledged'
  | 'Escalated';
export type BackupState =
  | 'Queued'
  | 'Running'
  | 'Verifying'
  | 'Completed'
  | 'Failed';
export type IntegrationState =
  | 'Disconnected'
  | 'Connecting'
  | 'Connected'
  | 'Warning';
export type HL7State =
  | 'Received'
  | 'Validated'
  | 'Processed'
  | 'Failed'
  | 'Reprocessed';

@Injectable()
export class WorkflowService {
  public readonly assignmentStateMachine: StateMachine<AssignmentState, any>;
  public readonly emergencyStateMachine: StateMachine<EmergencyState, any>;
  public readonly theatreStateMachine: StateMachine<TheatreState, any>;
  public readonly cArmStateMachine: StateMachine<CArmState, any>;
  public readonly leaveStateMachine: StateMachine<LeaveState, any>;
  public readonly notificationStateMachine: StateMachine<
    NotificationState,
    any
  >;
  public readonly backupStateMachine: StateMachine<BackupState, any>;
  public readonly integrationStateMachine: StateMachine<IntegrationState, any>;
  public readonly hl7StateMachine: StateMachine<HL7State, any>;

  constructor() {
    this.assignmentStateMachine = new StateMachine<AssignmentState, any>({
      name: 'Assignment',
      initialState: 'Created',
      transitions: [
        { from: 'Created', to: 'Sent' },
        { from: 'Created', to: 'Assigned' },
        { from: ['Assigned', 'Sent'], to: 'Accepted' },
        { from: ['Assigned', 'Sent'], to: 'Rejected' },
        { from: ['Assigned', 'Sent'], to: 'Cancelled' },
        { from: 'Accepted', to: 'In Progress' },
        { from: 'In Progress', to: 'Completed' },
      ],
    });

    this.emergencyStateMachine = new StateMachine<EmergencyState, any>({
      name: 'Emergency',
      initialState: 'Created', // Fallback Pending maps to Created contextually
      transitions: [
        { from: ['Pending', 'Created'], to: 'Sent' },
        { from: ['Pending', 'Created'], to: 'Assigned' },
        { from: ['Pending', 'Created'], to: 'Unassigned_Escalated' },
        { from: ['Assigned', 'Sent'], to: 'Accepted' },
        { from: ['Assigned', 'Sent'], to: 'Pending' }, // on reject
        { from: 'Accepted', to: 'In Progress' },
        { from: 'In Progress', to: 'Completed' },
        { from: 'Completed', to: 'Closed' },
        {
          from: ['Pending', 'Created', 'Assigned', 'Sent', 'Accepted'],
          to: 'Cancelled',
        },
      ],
    });

    this.theatreStateMachine = new StateMachine<TheatreState, any>({
      name: 'Theatre',
      initialState: 'Scheduled',
      transitions: [
        { from: ['Pending', 'Scheduled'], to: 'Sent' },
        { from: ['Pending', 'Scheduled'], to: 'Assigned' },
        { from: ['Pending', 'Scheduled'], to: 'Unassigned_Escalated' },
        { from: ['Assigned', 'Sent'], to: 'Confirmed' },
        { from: ['Assigned', 'Sent'], to: 'Accepted' },
        { from: ['Assigned', 'Sent'], to: 'Pending' }, // on reject
        { from: ['Confirmed', 'Accepted'], to: 'In Progress' },
        { from: 'In Progress', to: 'Completed' },
        {
          from: [
            'Pending',
            'Scheduled',
            'Assigned',
            'Sent',
            'Confirmed',
            'Accepted',
          ],
          to: 'Cancelled',
        },
      ],
    });

    this.cArmStateMachine = new StateMachine<CArmState, any>({
      name: 'C-Arm',
      initialState: 'Created',
      transitions: [
        { from: 'Created', to: 'Assigned' },
        { from: 'Assigned', to: 'Confirmed' },
        { from: 'Confirmed', to: 'In Progress' },
        { from: 'In Progress', to: 'Completed' },
        { from: ['Created', 'Assigned', 'Confirmed'], to: 'Cancelled' },
      ],
    });

    this.leaveStateMachine = new StateMachine<LeaveState, any>({
      name: 'Leave',
      initialState: 'Submitted',
      transitions: [
        { from: ['Submitted', 'Pending'], to: 'Pending Review' },
        { from: ['Pending Review', 'Submitted', 'Pending'], to: 'Approved' },
        { from: ['Pending Review', 'Submitted', 'Pending'], to: 'Rejected' },
        {
          from: ['Submitted', 'Pending', 'Pending Review', 'Approved'],
          to: 'Cancelled',
        },
      ],
    });

    this.notificationStateMachine = new StateMachine<NotificationState, any>({
      name: 'Notification',
      initialState: 'Created',
      transitions: [
        { from: 'Created', to: 'Sent' },
        { from: 'Sent', to: 'Delivered' },
        { from: ['Sent', 'Delivered'], to: 'Viewed' },
        { from: ['Sent', 'Delivered', 'Viewed'], to: 'Acknowledged' },
        { from: ['Created', 'Sent', 'Delivered', 'Viewed'], to: 'Escalated' },
      ],
    });

    this.backupStateMachine = new StateMachine<BackupState, any>({
      name: 'Backup',
      initialState: 'Queued',
      transitions: [
        { from: 'Queued', to: 'Running' },
        { from: 'Running', to: 'Verifying' },
        { from: 'Verifying', to: 'Completed' },
        { from: ['Running', 'Verifying', 'Queued'], to: 'Failed' },
      ],
    });

    this.integrationStateMachine = new StateMachine<IntegrationState, any>({
      name: 'Integration',
      initialState: 'Disconnected',
      transitions: [
        { from: 'Disconnected', to: 'Connecting' },
        { from: 'Connecting', to: 'Connected' },
        { from: 'Connected', to: 'Warning' },
        { from: ['Connected', 'Warning', 'Connecting'], to: 'Disconnected' },
      ],
    });

    this.hl7StateMachine = new StateMachine<HL7State, any>({
      name: 'HL7 Message',
      initialState: 'Received',
      transitions: [
        { from: 'Received', to: 'Validated' },
        { from: 'Validated', to: 'Processed' },
        { from: ['Received', 'Validated', 'Processed'], to: 'Failed' },
        { from: 'Failed', to: 'Reprocessed' },
        { from: 'Reprocessed', to: 'Validated' },
      ],
    });
  }
}
