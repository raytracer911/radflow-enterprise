export interface NotificationTemplate {
  id: string;
  title: string;
  body: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  recipients?: string[];
}

export const NOTIFICATION_TEMPLATES: Record<string, NotificationTemplate> = {
  ntf002: {
    id: 'ntf002',
    title: 'New Assignment',
    body: 'You have been assigned a new task.',
    priority: 'High',
  },
  ntf004: {
    id: 'ntf004',
    title: 'Assignment Accepted',
    body: 'Assignment has been accepted.',
    priority: 'Medium',
    recipients: ['Supervisor'],
  },
  ntf006: {
    id: 'ntf006',
    title: 'Assignment Completed',
    body: 'Assignment has been completed.',
    priority: 'Medium',
    recipients: ['Supervisor'],
  },
  ntf007: {
    id: 'ntf007',
    title: 'Assignment Rejected',
    body: 'Assignment has been rejected.',
    priority: 'High',
    recipients: ['Supervisor'],
  },
  ntf008: {
    id: 'ntf008',
    title: 'Emergency Request',
    body: 'Immediate radiology assistance required.',
    priority: 'Critical',
  },
  ntf010: {
    id: 'ntf010',
    title: 'Emergency Escalated',
    body: 'Emergency request has exceeded response time.',
    priority: 'Critical',
  },
  ntf012: {
    id: 'ntf012',
    title: 'Emergency Completed',
    body: 'Emergency request has been completed.',
    priority: 'Medium',
    recipients: ['Supervisor'],
  },
  ntf013: {
    id: 'ntf013',
    title: 'Upcoming Theatre Case',
    body: 'Theatre procedure scheduled.',
    priority: 'High',
  },
  ntf015: {
    id: 'ntf015',
    title: 'Theatre Escalation',
    body: 'No Confirmation.',
    priority: 'High',
    recipients: ['Supervisor'],
  },
  ntf016: {
    id: 'ntf016',
    title: 'Upcoming C-Arm Procedure',
    body: 'Upcoming C-Arm surgical procedure.',
    priority: 'High',
  },
  ntf017: {
    id: 'ntf017',
    title: 'Leave Approved',
    body: 'Leave Approved.',
    priority: 'Medium',
  },
  ntf018: {
    id: 'ntf018',
    title: 'Leave Rejected',
    body: 'Leave Rejected.',
    priority: 'Medium',
  },
  ntf019: {
    id: 'ntf019',
    title: 'Shift Assigned',
    body: 'Shift Assigned.',
    priority: 'Medium',
  },
  ntf020: {
    id: 'ntf020',
    title: 'Shift Updated',
    body: 'Shift Updated.',
    priority: 'Medium',
  },
  ntf021: {
    id: 'ntf021',
    title: 'Escalation Triggered',
    body: 'Escalation Triggered.',
    priority: 'Critical',
    recipients: ['Supervisor', 'Administrator'],
  },
  ntf022: {
    id: 'ntf022',
    title: 'Backup Completed',
    body: 'Backup Completed.',
    priority: 'Low',
  },
  ntf023: {
    id: 'ntf023',
    title: 'Backup Failed',
    body: 'Backup Failed.',
    priority: 'Critical',
  },
  ntf024: {
    id: 'ntf024',
    title: 'RIS Connection Failure',
    body: 'RIS Connection Failure.',
    priority: 'Critical',
  },
  ntf025: {
    id: 'ntf025',
    title: 'HL7 Processing Error',
    body: 'HL7 Processing Error.',
    priority: 'High',
  },
  ntf026: {
    id: 'ntf026',
    title: 'System Warning',
    body: 'System Warning.',
    priority: 'High',
  },
  ntf027: {
    id: 'ntf027',
    title: 'Database Service Failure',
    body: 'Database Service Failure.',
    priority: 'Critical',
  },
  ntf032: {
    id: 'ntf032',
    title: 'Assignment Reminder',
    body: 'You have a pending clinical assignment. Please review and acknowledge.',
    priority: 'High',
  },
  ntf033: {
    id: 'ntf033',
    title: 'New Leave Request Submitted',
    body: 'A staff clinician has submitted a new leave request for supervisor review.',
    priority: 'Medium',
    recipients: ['Supervisor', 'Administrator'],
  },
};

// Map legacy eventType keys to standard template keys
export const LEGACY_TEMPLATE_MAP: Record<string, string> = {
  THEATRE_PREOP_24H: 'ntf013',
  THEATRE_PREOP_1H: 'ntf013',
  THEATRE_PREOP_30M: 'ntf013',
  THEATRE_PREOP_60M: 'ntf013',
  THEATRE_PREOP_15M: 'ntf013',
  CARM_PREOP_60M: 'ntf016',
  CARM_PREOP_30M: 'ntf016',
  CARM_PREOP_15M: 'ntf016',
  CARM_REMINDER: 'ntf016',
  THEATRE_SLA_ESCALATION: 'ntf015',
  CARM_SLA_ESCALATION: 'ntf021',
  SUPERVISOR_ESCALATION: 'ntf021',
  ROUTING_ESCALATION: 'ntf021',
  USER_REMINDER_LEVEL_1: 'ntf032',
  USER_REMINDER_LEVEL_2: 'ntf032',
  ASSIGNMENT_REMINDER_1: 'ntf032',
  ASSIGNMENT_REMINDER_2: 'ntf032',
  ASSIGNMENT_REMINDER_3: 'ntf032',
  EMERGENCY_ASSIGNMENT: 'ntf008',
  SHIFT_REMINDER_12H: 'ntf019',
  SHIFT_REMINDER_1H: 'ntf019',
  SHIFT_REMINDER_15M: 'ntf019',
  LEAVE_EXPIRY_REMINDER: 'ntf017',
  LEAVE_REQUESTED: 'ntf033',
  LEAVE_SUBMITTED: 'ntf033',
  LEAVE_APPROVED: 'ntf017',
  LEAVE_REJECTED: 'ntf018',
  LEAVE_PENDING_REVIEW: 'ntf033',
};

// Metadata for catalog reference and compliance auditing
export const NOTIFICATION_METADATA = {
  ntf001: {
    name: 'Notification Priority Levels',
    values: ['Critical', 'High', 'Medium', 'Low'],
  },
  ntf028: {
    name: 'Notification Delivery States',
    values: [
      'Created',
      'Queued',
      'Sent',
      'Delivered',
      'Viewed',
      'Acknowledged',
      'Escalated',
      'Failed',
    ],
  },
  ntf029: {
    name: 'High Priority Retry Policy',
    attempts: 3,
  },
  ntf030: {
    name: 'Critical Priority Retry Policy',
    attempts: 5,
  },
  ntf031: {
    name: 'Retry Schedule',
    intervals: [60000, 180000, 300000, 600000, 900000], // 1m, 3m, 5m, 10m, 15m
  },
  ntf032: {
    name: 'Assignment Reminder Rules',
    triggerOn: 'Assignment Not Accepted within timeout',
  },
  ntf033: {
    name: 'Assignment Escalation Policy Flow',
    flow: [
      'Assignment Created',
      'Reminder',
      'Reminder',
      'Supervisor Alert',
      'Reassignment',
    ],
  },
  ntf034: {
    name: 'Emergency Escalation Policy Flow',
    flow: [
      'Emergency Created',
      'Reminder',
      'Reminder',
      'Supervisor Alert',
      'Department Alert',
    ],
  },
  ntf035: {
    name: 'Theatre Escalation Policy Flow',
    flow: [
      'Theatre Scheduled',
      'Reminder',
      'No Confirmation',
      'Supervisor Alert',
    ],
  },
  ntf036: {
    name: 'C-Arm Escalation Policy Flow',
    flow: ['Reminder', 'No Confirmation', 'Supervisor Alert'],
  },
  ntf037: {
    name: 'Notification Retention Policy',
    minRetentionDays: 365,
  },
};

export function getTemplate(templateId: string): NotificationTemplate | null {
  const resolvedId = LEGACY_TEMPLATE_MAP[templateId] || templateId;
  return NOTIFICATION_TEMPLATES[resolvedId] || null;
}
