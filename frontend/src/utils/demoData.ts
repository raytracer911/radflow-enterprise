/**
 * Deterministic demo dataset used by Demo Data Mode (see utils/demoMode.ts).
 *
 * Everything here is fabricated for UI testing. Patient identifiers are all
 * prefixed "DEMO-" so demo records can never be mistaken for real clinical data.
 * The data is generated from a fixed seed so it stays stable across reloads,
 * which makes visual comparisons and screenshots repeatable.
 */

// ---------------------------------------------------------------- helpers

let seed = 20260807;
const rnd = () => {
  // Mulberry32 — small deterministic PRNG
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
const int = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;

const uuid = (n: number) =>
  `demo0000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const now = () => new Date();
const iso = (d: Date) => d.toISOString();
const daysFromNow = (d: number, hour = 9, minute = 0) => {
  const dt = new Date();
  dt.setDate(dt.getDate() + d);
  dt.setHours(hour, minute, 0, 0);
  return dt;
};
const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600 * 1000);
const dateOnly = (d: Date) => d.toISOString().split('T')[0];

// ---------------------------------------------------------------- reference

const MODALITIES = ['CT', 'MRI', 'X-Ray', 'Ultrasound', 'Mammography', 'C-Arm', 'Portable'];
const FIRST = ['Amina', 'Yusuf', 'Layla', 'Omar', 'Sara', 'Khalid', 'Noor', 'Hassan', 'Mariam', 'Tariq', 'Fatima', 'Idris'];
const LAST = ['Haddad', 'Nasser', 'Farouk', 'Rahman', 'Aziz', 'Mansour', 'Salim', 'Darwish', 'Kamal', 'Rashid', 'Zahra', 'Bakr'];
const LOCATIONS = ['ER Bay 1', 'ER Bay 3', 'Ward 4B', 'ICU', 'Theatre 2', 'Theatre 5', 'Radiology Suite A', 'Trauma Bay'];
const PROCEDURES = ['Hip Arthroplasty', 'Spinal Fusion', 'ORIF Femur', 'Laparoscopy', 'Knee Replacement', 'Cardiac Cath'];

export const departments = [
  { id: uuid(1), name: 'Diagnostic Radiology', description: 'General diagnostic imaging' },
  { id: uuid(2), name: 'Interventional Radiology', description: 'Image-guided procedures' },
  { id: uuid(3), name: 'Emergency Imaging', description: 'ED and trauma coverage' },
  { id: uuid(4), name: 'Theatre Support', description: 'Intra-operative imaging' },
];

const ROLES = ['Radiographer', 'Supervisor', 'Reception', 'ER User', 'Theatre User', 'Administrator'];

// ---------------------------------------------------------------- staff

export const staff = Array.from({ length: 12 }, (_, i) => {
  const first = FIRST[i % FIRST.length];
  const last = LAST[i % LAST.length];
  const dept = departments[i % departments.length];
  const quals = Array.from({ length: int(1, 3) }, () => pick(MODALITIES));
  return {
    id: uuid(100 + i),
    employeeNumber: `DEMO-EMP-${String(1001 + i)}`,
    firstName: first,
    lastName: last,
    email: `${first.toLowerCase()}.${last.toLowerCase()}@demo.radflow.local`,
    mobileNumber: `+9665${String(int(10000000, 99999999))}`,
    isActive: i % 9 !== 8,
    status: i % 9 === 8 ? 'Suspended' : 'Active',
    availability: ['Available', 'Available', 'Busy', 'Break', 'Off Duty'][i % 5],
    employmentStatus: 'Full-Time',
    departmentId: dept.id,
    department: dept,
    userId: uuid(300 + i),
    user: {
      id: uuid(300 + i),
      username: `${first.toLowerCase()}${i}`,
      email: `${first.toLowerCase()}.${last.toLowerCase()}@demo.radflow.local`,
      role: { name: ROLES[i % ROLES.length] },
      userRoles: [{ role: { name: ROLES[i % ROLES.length] } }],
    },
    staffQualifications: [...new Set(quals)].map((q, qi) => ({
      id: uuid(400 + i * 10 + qi),
      staffId: uuid(100 + i),
      qualificationId: uuid(500 + MODALITIES.indexOf(q)),
      qualification: { id: uuid(500 + MODALITIES.indexOf(q)), name: q, modality: q },
    })),
    createdAt: iso(daysFromNow(-int(30, 400))),
  };
});

export const qualifications = MODALITIES.map((m, i) => ({
  id: uuid(500 + i),
  name: m,
  modality: m,
  description: `${m} operating competency`,
}));

export const users = staff.map((s, i) => ({
  id: s.userId,
  username: s.user.username,
  email: s.email,
  isActive: i % 11 !== 10,
  isLocked: i % 13 === 12,
  roleId: uuid(600 + (i % ROLES.length)),
  role: { id: uuid(600 + (i % ROLES.length)), name: ROLES[i % ROLES.length] },
  staffId: s.id,
  lastLogin: iso(hoursFromNow(-int(1, 72))),
  createdAt: s.createdAt,
}));

export const roles = ROLES.map((r, i) => ({
  id: uuid(600 + i),
  name: r,
  description: `${r} access profile`,
  isActive: true,
}));

// ---------------------------------------------------------------- shifts

export const shiftTemplates = [
  { name: 'Morning', start: '07:00', end: '15:00', h: 8 },
  { name: 'Evening', start: '15:00', end: '23:00', h: 8 },
  { name: 'Night', start: '23:00', end: '07:00', h: 8 },
  { name: 'Early Cover', start: '06:00', end: '14:00', h: 8 },
  { name: 'Late Cover', start: '14:00', end: '22:00', h: 8 },
  { name: 'Weekend Long Day', start: '08:00', end: '20:00', h: 12 },
].map((t, i) => ({
  id: uuid(700 + i),
  shiftName: t.name,
  name: t.name,
  startTime: t.start,
  endTime: t.end,
  durationHours: t.h,
  shiftType: t.h === 12 ? 'Long Day' : 'Standard',
  active: true,
  isActive: true,
  isSeasonal: i === 5,
  isRamadan: false,
  departmentId: departments[i % departments.length].id,
  createdAt: iso(daysFromNow(-120)),
}));

export const staffShifts = Array.from({ length: 36 }, (_, i) => {
  const s = staff[i % staff.length];
  const tpl = shiftTemplates[i % shiftTemplates.length];
  const day = daysFromNow(Math.floor(i / 5) - 3);
  return {
    id: uuid(800 + i),
    staffId: s.id,
    staff: s,
    shiftTemplateId: tpl.id,
    shiftTemplate: tpl,
    shiftDate: dateOnly(day),
    startTime: tpl.startTime,
    endTime: tpl.endTime,
    durationHours: tpl.durationHours,
    assignedBy: 'demo-scheduler',
    status: ['Published', 'Published', 'Draft', 'Completed'][i % 4],
    isSeasonal: false,
    isRamadan: false,
    departmentId: s.departmentId,
    department: s.department,
    createdAt: iso(daysFromNow(-10)),
  };
});

// ---------------------------------------------------------------- leave

export const leaveRequests = Array.from({ length: 7 }, (_, i) => {
  const s = staff[(i * 2) % staff.length];
  const start = daysFromNow(int(2, 30));
  const end = new Date(start);
  end.setDate(end.getDate() + int(1, 6));
  return {
    id: uuid(900 + i),
    staffId: s.id,
    staff: { id: s.id, firstName: s.firstName, lastName: s.lastName },
    startDate: iso(start),
    endDate: iso(end),
    leaveType: ['Annual', 'Sick', 'Emergency', 'Training'][i % 4],
    status: ['Pending', 'Approved', 'Pending', 'Rejected'][i % 4],
    reason: ['Family travel', 'Medical appointment', 'Conference attendance', 'Personal leave'][i % 4],
    createdAt: iso(daysFromNow(-int(1, 20))),
  };
});

// ---------------------------------------------------------------- requests

export const emergencyRequests = Array.from({ length: 8 }, (_, i) => {
  const modality = MODALITIES[i % MODALITIES.length];
  const assigned = i % 3 !== 2;
  const s = staff[i % staff.length];
  return {
    id: uuid(1000 + i),
    patientId: `DEMO-PAT-${String(4100 + i)}`,
    patientIdentifier: `DEMO-PAT-${String(4100 + i)}`,
    location: LOCATIONS[i % LOCATIONS.length],
    modality,
    requestedModality: modality,
    requestType: `${modality} — trauma series`,
    urgencyLevel: ['CRITICAL', 'HIGH', 'NORMAL'][i % 3],
    priority: ['Critical', 'High', 'Normal'][i % 3],
    triagePriority: (i % 3) + 1,
    status: ['Pending', 'Assigned', 'In Progress', 'Completed'][i % 4],
    isAcknowledged: i % 2 === 0,
    durationMinutes: int(15, 60),
    notes: 'Demo record — not a real clinical request.',
    createdAt: iso(hoursFromNow(-int(1, 30))),
    assignment: assigned ? { id: uuid(1200 + i), staffId: s.id, assignedStaffId: s.id } : null,
  };
});

export const theatreRequests = Array.from({ length: 8 }, (_, i) => {
  const modality = i % 3 === 0 ? 'C-Arm' : MODALITIES[i % MODALITIES.length];
  const s = staff[(i + 3) % staff.length];
  return {
    id: uuid(1100 + i),
    patientId: `DEMO-PAT-${String(5200 + i)}`,
    procedureName: PROCEDURES[i % PROCEDURES.length],
    theatreRoom: `Theatre ${(i % 6) + 1}`,
    location: `Theatre ${(i % 6) + 1}`,
    scheduledDatetime: iso(daysFromNow(int(0, 6), int(8, 16))),
    scheduledTime: iso(daysFromNow(int(0, 6), int(8, 16))),
    modality,
    durationMinutes: int(30, 180),
    cArmRequired: modality === 'C-Arm',
    status: ['Pending', 'Scheduled', 'In Progress', 'Completed'][i % 4],
    surgeon: `Dr. ${LAST[(i + 4) % LAST.length]}`,
    notes: 'Demo record — not a real clinical case.',
    createdAt: iso(daysFromNow(-int(1, 10))),
    assignment: i % 4 !== 3 ? { id: uuid(1300 + i), staffId: s.id, assignedStaffId: s.id } : null,
  };
});

// NOTE: the scheduler page renders these directly as text (string[]), not objects.
export const theatreAlerts = theatreRequests
  .slice(0, 3)
  .map(
    (t) =>
      `T-30 countdown: ${t.procedureName} in ${t.theatreRoom} at ${new Date(t.scheduledDatetime).toLocaleTimeString()} — C-Arm coverage required.`,
  );

export const carmAssets = Array.from({ length: 5 }, (_, i) => ({
  id: `DEMO-CARM-${i + 1}`,
  assetTag: `DEMO-CARM-${i + 1}`,
  name: `Mobile C-Arm Unit ${i + 1}`,
  status: ['Available', 'In Use', 'Maintenance', 'Available', 'In Use'][i],
  batteryLevel: int(15, 100),
  location: LOCATIONS[i % LOCATIONS.length],
  lastServiced: iso(daysFromNow(-int(10, 120))),
}));

// ---------------------------------------------------------------- assignments

export const assignments = Array.from({ length: 10 }, (_, i) => {
  const s = staff[i % staff.length];
  const em = i % 2 === 0 ? [emergencyRequests[i % emergencyRequests.length]] : [];
  const th = i % 2 === 1 ? [theatreRequests[i % theatreRequests.length]] : [];
  return {
    id: uuid(1200 + i),
    staffId: s.id,
    assignedStaffId: s.id,
    staff: { id: s.id, firstName: s.firstName, lastName: s.lastName },
    score: Number((60 + rnd() * 40).toFixed(1)),
    scoreBreakdown: JSON.stringify({
      qualification: int(20, 40),
      proximity: int(10, 30),
      workload: int(10, 25),
      seniority: int(5, 15),
    }),
    assignmentType: i % 2 === 0 ? 'Emergency' : 'Theatre',
    priority: ['Critical', 'High', 'Normal'][i % 3],
    status: ['Pending', 'Accepted', 'In Progress', 'Completed', 'Rejected'][i % 5],
    createdAt: iso(hoursFromNow(-int(1, 48))),
    assignmentTime: iso(hoursFromNow(-int(1, 48))),
    emergencyRequests: em,
    theatreRequests: th,
  };
});

export const pendingRouterRequests = emergencyRequests
  .filter((e) => e.status === 'Pending')
  .map((e) => ({ ...e, requestType: 'emergency' }));

// ---------------------------------------------------------------- notifications

export const notifications = Array.from({ length: 10 }, (_, i) => ({
  id: uuid(1500 + i),
  title: [
    'New emergency assignment',
    'Shift published',
    'Leave request approved',
    'C-Arm battery low',
    'Theatre case rescheduled',
  ][i % 5],
  message: [
    'A CT trauma series has been routed to you in ER Bay 1.',
    'Your roster for next week is now published.',
    'Your annual leave request has been approved.',
    'Mobile C-Arm Unit 3 battery is below 20%.',
    'Hip Arthroplasty in Theatre 2 moved to 14:30.',
  ][i % 5],
  type: ['ASSIGNMENT', 'SHIFT', 'LEAVE', 'CARM', 'THEATRE'][i % 5],
  priority: ['High', 'Normal', 'Normal', 'Critical', 'Normal'][i % 5],
  isRead: i > 3,
  read: i > 3,
  createdAt: iso(hoursFromNow(-i * 2 - 1)),
}));

// ---------------------------------------------------------------- reports

export const reports = Array.from({ length: 8 }, (_, i) => ({
  id: uuid(1600 + i),
  reportType: ['Daily Summary', 'Weekly Summary', 'Monthly Summary', 'Workforce Utilisation'][i % 4],
  name: `${['Daily', 'Weekly', 'Monthly', 'Workforce'][i % 4]} Report — ${dateOnly(daysFromNow(-i))}`,
  reportName: `${['Daily', 'Weekly', 'Monthly', 'Workforce'][i % 4]} Report — ${dateOnly(daysFromNow(-i))}`,
  filePath: `/demo/reports/report_${i + 1}.pdf`,
  format: ['PDF', 'XLSX', 'CSV'][i % 3],
  status: ['Completed', 'Completed', 'Generating'][i % 3],
  generatedAt: iso(daysFromNow(-i)),
  createdAt: iso(daysFromNow(-i)),
  fileSizeKb: int(80, 2400),
  generatedBy: 'demo-system',
}));

// ---------------------------------------------------------------- analytics

/** Matches KpiValue in utils/useRealTimeAnalytics. */
const kpi = (current: number, previous: number) => {
  const delta = Number((current - previous).toFixed(2));
  return {
    current,
    previous,
    delta,
    percentageDelta: previous === 0 ? 0 : Number(((delta / previous) * 100).toFixed(1)),
  };
};

/** Matches KpiData in utils/useRealTimeAnalytics. */
export const analyticsKpis = {
  workforce: {
    totalStaff: kpi(staff.length, staff.length - 1),
    activeStaff: kpi(staff.filter((s) => s.isActive).length, 10),
    onLeaveStaff: kpi(leaveRequests.filter((l) => l.status === 'Approved').length, 3),
    shiftCompliance: kpi(92.5, 89.1),
    assignmentLoad: kpi(3.4, 3.9),
  },
  assignment: {
    assignmentsCreated: kpi(428, 396),
    assignmentsAccepted: kpi(402, 371),
    assignmentsRejected: kpi(26, 25),
    assignmentsCompleted: kpi(391, 358),
    assignmentSuccessRate: kpi(94.2, 91.6),
  },
  emergency: {
    emergencyTotalCount: kpi(emergencyRequests.length * 9, 64),
    emergencyAvgResponseTime: kpi(46, 58),
    emergencyEscalationRate: kpi(7.4, 9.2),
    emergencyAvgCompletionTime: kpi(28, 31),
  },
  theatre: {
    theatreCasesScheduled: kpi(theatreRequests.length * 6, 42),
    theatreDelayedProcedures: kpi(4, 7),
    theatreCancelledProcedures: kpi(2, 1),
    theatreUtilizationPercentage: kpi(81.3, 76.8),
    carmUtilizationPercentage: kpi(64.7, 61.2),
  },
  security: {
    notificationsDelivered: kpi(1842, 1710),
    userLogins: kpi(213, 198),
    failedLogins: kpi(9, 14),
    permissionViolations: kpi(1, 3),
  },
};

/** Matches StaffUtilizationItem in AnalyticsDashboard. */
export const analyticsWorkforce = staff.slice(0, 8).map((s, i) => {
  const shiftMinutes = int(300, 540);
  const procedureMinutes = int(120, shiftMinutes);
  return {
    technologistId: s.id,
    name: `${s.firstName} ${s.lastName}`,
    status: s.status,
    availability: s.availability,
    activeShiftName: shiftTemplates[i % shiftTemplates.length].shiftName,
    shiftMinutes,
    procedureMinutes,
    utilizationRate: Number(((procedureMinutes / shiftMinutes) * 100).toFixed(1)),
  };
});

/** Matches PerformanceData in AnalyticsDashboard. */
export const analyticsPerformance = {
  emergencyResponseTime: 46,
  assignmentAcceptanceTime: 38,
  assignmentCompletionTime: 28,
  theatreUtilization: 81.3,
  cArmUtilization: 64.7,
  escalationRate: 7.4,
};

/** Matches SystemReportDimension[] in ReportsModule. */
export const systemReport = [
  { dimension: 'Database', status: 'Healthy', details: { latencyMs: 8, connections: 12 } },
  { dimension: 'Redis Cache', status: 'Healthy', details: { latencyMs: 2, keys: 3184 } },
  { dimension: 'Notification Queue', status: 'Warning', details: { queued: 14, failed: 2 } },
  { dimension: 'Storage', status: 'Healthy', details: { freeGb: 184, writable: true } },
  { dimension: 'WebSocket Gateway', status: 'Healthy', details: { clients: 7 } },
  { dimension: 'RIS / HL7 Broker', status: 'Warning', details: { pendingReview: 3 } },
];

// ---------------------------------------------------------------- system

export const configEntries = {
  NOTIFICATION_RETRY_COUNT: '3',
  REMINDER_INTERVAL: '5',
  ESCALATION_INTERVAL: '15',
  RIS_ENABLED: 'true',
  HL7_ENABLED: 'true',
  maintenance_mode: 'false',
  system_version: 'v1.0-demo',
  CONCURRENT_SESSION_MODE: 'MULTI',
};

export const integrationTelemetry = {
  messagesReceived: 1284,
  messagesProcessed: 1249,
  failedMessages: 35,
  retryAttempts: 52,
  connectionStatus: 'Connected',
};

export const integrationErrorQueue = Array.from({ length: 5 }, (_, i) => ({
  id: uuid(1700 + i),
  rawMessage: `MSH|^~\\&|DEMO_RIS|HOSP|RADFLOW|BROKER|20260807||ORM^O01|DEMOMSG${1000 + i}|P|2.4`,
  errorReason: [
    'Missing OBR segment',
    'Duplicate Order ID',
    'Unparseable scheduled time',
    'Unknown modality code',
    'Missing Patient Identifier in PID-3',
  ][i],
  status: ['Pending_Review', 'Retried', 'Pending_Review', 'Resolved', 'Pending_Review'][i],
  retryAttempts: int(0, 3),
  timestamp: iso(hoursFromNow(-i * 5 - 2)),
}));

/** Matches HealthData in AnalyticsDashboard (GET /health). */
export const healthData = {
  status: 'ok',
  database: 'Healthy',
  redis: 'Healthy',
  notifications: 'Degraded',
  storage: 'Healthy',
  notificationInfrastructure: {
    websocketGatewayAvailable: true,
    internalQueueSize: 14,
    cumulativeFailedDeliveries: 2,
    slas: {
      standard: { targetSeconds: 60, averageSeconds: 21, slaMet: true },
      emergency: { targetSeconds: 15, averageSeconds: 9, slaMet: true },
    },
  },
};

/** Matches MetricsData in AnalyticsDashboard (GET /health/metrics). */
export const healthMetrics = {
  platform: { nodeVersion: 'v20.11.1', platform: 'linux', arch: 'x64', pid: 4218 },
  system: {
    uptimeSeconds: 342190,
    memoryUsage: { rss: 431980544, heapTotal: 264241152, heapUsed: 198734512, external: 3821044 },
    cpuUsage: { user: 4821000, system: 1284000 },
  },
  thresholds: {
    totalUsers: users.length,
    activeStaff: staff.filter((s) => s.isActive).length,
    processedAssignments: 391,
    pendingClinicalQueueSize: 37,
  },
};

export const backups = Array.from({ length: 6 }, (_, i) => ({
  id: uuid(1800 + i),
  filename: `demo_backup_${dateOnly(daysFromNow(-i * 7))}.enc`,
  backupType: i % 3 === 0 ? 'Full' : 'Incremental',
  sizeMb: int(40, 620),
  status: 'Completed',
  createdAt: iso(daysFromNow(-i * 7)),
}));

export const upgradeHistory = Array.from({ length: 4 }, (_, i) => ({
  id: uuid(1900 + i),
  fromVersion: `v0.${9 - i}`,
  toVersion: `v1.${i}`,
  status: i === 0 ? 'Completed' : 'Completed',
  executedAt: iso(daysFromNow(-i * 45 - 5)),
  durationSeconds: int(40, 400),
}));

export const auditLogs = Array.from({ length: 12 }, (_, i) => ({
  id: uuid(2000 + i),
  eventType: ['LOGIN_SUCCESS', 'ASSIGNMENT_CREATED', 'SHIFT_PUBLISHED', 'CONFIG_UPDATED', 'LEAVE_APPROVED'][i % 5],
  userId: users[i % users.length].id,
  user: { username: users[i % users.length].username },
  description: [
    'User signed in successfully',
    'Assignment routed to technologist',
    'Weekly roster published',
    'Escalation SLA updated',
    'Leave request approved',
  ][i % 5],
  reason: null,
  timestamp: iso(hoursFromNow(-i * 3 - 1)),
  createdAt: iso(hoursFromNow(-i * 3 - 1)),
}));

export const dashboardSummary = {
  activeStaff: staff.filter((s) => s.isActive).length,
  pendingAssignments: assignments.filter((a) => a.status === 'Pending').length,
  activeEmergencies: emergencyRequests.filter((e) => e.status !== 'Completed').length,
  todayTheatreCases: theatreRequests.length,
  unreadNotifications: notifications.filter((n) => !n.isRead).length,
  slaCompliancePercent: 94.2,
};

export const demoTimestamp = iso(now());
