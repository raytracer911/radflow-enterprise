// Escalation Constants
export const ASSIGNMENT_TIMEOUT_MINUTES = 5;
export const EMERGENCY_TIMEOUT_MINUTES = 5;
export const THEATRE_CONFIRMATION_TIMEOUT_MINUTES = 30;
export const C_ARM_CONFIRMATION_TIMEOUT_MINUTES = 30;

// Reminder Constants
export const SHIFT_REMINDERS = [12 * 60, 60, 15]; // in minutes (12 hours, 1 hour, 15 minutes)
export const THEATRE_REMINDERS = [60, 30, 15]; // in minutes (60 minutes, 30 minutes, 15 minutes)

// Security Constants
export const JWT_EXPIRY_HOURS = 0.25; // 15 minutes (conservative hospital security, Vol 4)
export const REFRESH_TOKEN_EXPIRY_DAYS = 7; // 7 days (conservative hospital security, Vol 4)
export const MAX_FAILED_LOGINS = 5;
export const ACCOUNT_LOCK_DURATION_MINUTES = 15;

// Backup Constants
export const INCREMENTAL_BACKUP_FREQUENCY = 'Daily';
export const FULL_BACKUP_FREQUENCY = 'Weekly';
export const BACKUP_RETENTION_DAYS = 365;

// Audit Constants
export const AUDIT_RETENTION = 'Permanent';
export const DELETION_ALLOWED = false;

// Reporting Constants
export const DEFAULT_EXPORT_FORMATS = ['PDF', 'CSV', 'XLSX'];

// System Configuration Keys
export const RIS_ENABLED = 'ris_enabled';
export const HL7_ENABLED = 'hl7_enabled';
export const NOTIFICATION_ENABLED = 'notification_enabled';
export const BACKUP_ENABLED = 'backup_enabled';
export const AUDIT_ENABLED = 'audit_enabled';
export const MAINTENANCE_MODE = 'maintenance_mode';
