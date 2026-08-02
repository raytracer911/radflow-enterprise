import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcryptjs';
import 'dotenv/config';

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  process.env.BYPASS_RETENTION_GUARD = 'true';
  console.log('Seeding database with TDD Volume 2 Step 1 requirements...');

  // 1. Clear existing data in correct dependency order to prevent FK violations
  await prisma.notificationEscalation.deleteMany({});
  await prisma.notificationDevice.deleteMany({});
  await prisma.analyticsDailySummary.deleteMany({});
  await prisma.systemConfig.deleteMany({});
  await prisma.backupLog.deleteMany({});
  await prisma.systemHealthLog.deleteMany({});
  await prisma.refreshToken.deleteMany({});
  await prisma.staffShift.deleteMany({});
  await prisma.leaveRequest.deleteMany({});
  await prisma.leaveType.deleteMany({});
  await prisma.shiftTemplate.deleteMany({});
  await prisma.cArmRequest.deleteMany({});
  await prisma.theatreRequest.deleteMany({});
  await prisma.emergencyRequest.deleteMany({});
  await prisma.modality.deleteMany({});
  await prisma.assignmentHistory.deleteMany({});
  await prisma.assignment.deleteMany({});
  await prisma.staffQualification.deleteMany({});
  await prisma.staff.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.rolePermission.deleteMany({});
  await prisma.role.deleteMany({});
  await prisma.permission.deleteMany({});
  await prisma.department.deleteMany({});
  await prisma.qualification.deleteMany({});
  await prisma.notification.deleteMany({});
  await prisma.report.deleteMany({});
  await prisma.shift.deleteMany({});

  // 2. Seed departments
  const departments = [
    { name: 'Radiology', description: 'Department of diagnostic radiology and imaging' },
    { name: 'Emergency', description: 'Emergency medical services and trauma triage' },
    { name: 'Operation Theatre', description: 'Surgical operations and coverage room' },
    { name: 'Portable Imaging', description: 'Mobile and portable imaging services' },
  ];

  const createdDepartments: Record<string, any> = {};
  for (const d of departments) {
    const dept = await prisma.department.create({ data: d });
    createdDepartments[d.name] = dept;
    console.log(`Created department: ${d.name}`);
  }

  // 3. Seed roles
  const roles = [
    { name: 'Administrator', description: 'System Administrator with full access' },
    { name: 'Department Administrator', description: 'Department level administration' },
    { name: 'Supervisor', description: 'Shift and request Supervisor' },
    { name: 'Radiographer', description: 'Radiographer / Technologist user' },
    { name: 'Theatre User', description: 'Surgical Theatre user' },
    { name: 'ER User', description: 'Emergency Room user' },
    { name: 'Read Only Auditor', description: 'Read only access for audits' },
    // Compatibility fallbacks for older tests
    { name: 'Reception', description: 'Reception desk user' },
    { name: 'Emergency', description: 'Emergency Room user' },
    { name: 'Theatre', description: 'Surgical theatre user' },
    { name: 'Staff', description: 'Technologist/Staff profile' },
  ];

  const createdRoles: Record<string, any> = {};
  for (const r of roles) {
    const role = await prisma.role.create({ data: r });
    createdRoles[r.name] = role;
    console.log(`Created role: ${r.name}`);
  }

  // 4. Seed permissions
  const permissions = [
    // User Management
    { code: 'user.view', name: 'View Users', module: 'User Management' },
    { code: 'user.create', name: 'Create Users', module: 'User Management' },
    { code: 'user.edit', name: 'Edit Users', module: 'User Management' },
    { code: 'user.deactivate', name: 'Deactivate Users', module: 'User Management' },
    { code: 'user.activate', name: 'Activate Users', module: 'User Management' },
    { code: 'user.reset_password', name: 'Reset Passwords', module: 'User Management' },

    // Staff Permissions
    { code: 'staff.view', name: 'View Staff', module: 'Staff Management' },
    { code: 'staff.create', name: 'Create Staff', module: 'Staff Management' },
    { code: 'staff.edit', name: 'Edit Staff', module: 'Staff Management' },
    { code: 'staff.assign_qualification', name: 'Assign Qualification', module: 'Staff Management' },
    { code: 'staff.remove_qualification', name: 'Remove Qualification', module: 'Staff Management' },

    // Shift Permissions
    { code: 'shift.view', name: 'View Shifts', module: 'Shift Management' },
    { code: 'shift.create', name: 'Create Shifts', module: 'Shift Management' },
    { code: 'shift.edit', name: 'Edit Shifts', module: 'Shift Management' },
    { code: 'shift.publish', name: 'Publish Shifts', module: 'Shift Management' },
    { code: 'shift.assign', name: 'Assign Shifts', module: 'Shift Management' },

    // Leave Permissions
    { code: 'leave.view', name: 'View Leave', module: 'Leave Management' },
    { code: 'leave.submit', name: 'Submit Leave', module: 'Leave Management' },
    { code: 'leave.approve', name: 'Approve Leave', module: 'Leave Management' },
    { code: 'leave.reject', name: 'Reject Leave', module: 'Leave Management' },

    // Assignment Permissions
    { code: 'assignment.view', name: 'View Assignments', module: 'Assignment Management' },
    { code: 'assignment.create', name: 'Create Assignments', module: 'Assignment Management' },
    { code: 'assignment.edit', name: 'Edit Assignments', module: 'Assignment Management' },
    { code: 'assignment.accept', name: 'Accept Assignments', module: 'Assignment Management' },
    { code: 'assignment.reject', name: 'Reject Assignments', module: 'Assignment Management' },
    { code: 'assignment.complete', name: 'Complete Assignments', module: 'Assignment Management' },
    { code: 'assignment.reassign', name: 'Reassign Assignments', module: 'Assignment Management' },
    { code: 'assignment.cancel', name: 'Cancel Assignments', module: 'Assignment Management' },

    // Emergency Permissions
    { code: 'emergency.view', name: 'View Emergencies', module: 'Emergency Management' },
    { code: 'emergency.create', name: 'Create Emergencies', module: 'Emergency Management' },
    { code: 'emergency.edit', name: 'Edit Emergencies', module: 'Emergency Management' },
    { code: 'emergency.close', name: 'Close Emergencies', module: 'Emergency Management' },
    { code: 'emergency.cancel', name: 'Cancel Emergencies', module: 'Emergency Management' },

    // Theatre Permissions
    { code: 'theatre.view', name: 'View Theatre Requests', module: 'Theatre Management' },
    { code: 'theatre.create', name: 'Create Theatre Requests', module: 'Theatre Management' },
    { code: 'theatre.edit', name: 'Edit Theatre Requests', module: 'Theatre Management' },
    { code: 'theatre.cancel', name: 'Cancel Theatre Requests', module: 'Theatre Management' },

    // C-Arm Permissions
    { code: 'carm.view', name: 'View C-Arm', module: 'C-Arm Management' },
    { code: 'carm.create', name: 'Create C-Arm', module: 'C-Arm Management' },
    { code: 'carm.edit', name: 'Edit C-Arm', module: 'C-Arm Management' },
    { code: 'carm.cancel', name: 'Cancel C-Arm', module: 'C-Arm Management' },

    // Notification Permissions
    { code: 'notification.view', name: 'View Notifications', module: 'Notification Management' },
    { code: 'notification.acknowledge', name: 'Acknowledge Notifications', module: 'Notification Management' },
    { code: 'notification.manage', name: 'Manage Notifications', module: 'Notification Management' },

    // Report Permissions
    { code: 'report.view', name: 'View Reports', module: 'Report Management' },
    { code: 'report.generate', name: 'Generate Reports', module: 'Report Management' },
    { code: 'report.export', name: 'Export Reports', module: 'Report Management' },

    // Analytics Permissions
    { code: 'analytics.view', name: 'View Analytics', module: 'Analytics' },
    { code: 'analytics.export', name: 'Export Analytics', module: 'Analytics' },

    // Audit Permissions
    { code: 'audit.view', name: 'View Audit Logs', module: 'Audit Management' },
    { code: 'audit.export', name: 'Export Audit Logs', module: 'Audit Management' },

    // Backup Permissions
    { code: 'backup.view', name: 'View Backups', module: 'Backup Management' },
    { code: 'backup.create', name: 'Create Backups', module: 'Backup Management' },
    { code: 'backup.verify', name: 'Verify Backups', module: 'Backup Management' },
    { code: 'backup.restore', name: 'Restore Backups', module: 'Backup Management' },

    // Integration Permissions
    { code: 'integration.view', name: 'View Integrations', module: 'Integration Management' },
    { code: 'integration.enable', name: 'Enable Integrations', module: 'Integration Management' },
    { code: 'integration.disable', name: 'Disable Integrations', module: 'Integration Management' },
    { code: 'integration.manage', name: 'Manage Integrations', module: 'Integration Management' },

    // Configuration Permissions
    { code: 'config.view', name: 'View Configuration', module: 'Configuration Management' },
    { code: 'config.edit', name: 'Edit Configuration', module: 'Configuration Management' },
  ];

  const createdPermissions: Record<string, any> = {};
  for (const p of permissions) {
    const perm = await prisma.permission.create({ data: { ...p, description: p.name } });
    createdPermissions[p.code] = perm;
  }
  console.log('Created all permissions.');

  // 5. Connect permissions to roles via RolePermission composite table
  const rolePermissionMaps: Record<string, string[]> = {
    'Administrator': permissions.map(p => p.code),
    'Department Administrator': [
      ...permissions.filter(p => p.code.startsWith('staff.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('shift.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('leave.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('assignment.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('report.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('analytics.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('integration.')).map(p => p.code),
      'notification.view', 'notification.acknowledge'
    ],
    'Supervisor': [
      'staff.view', 'staff.create', 'staff.edit',
      'staff.assign_qualification', 'staff.remove_qualification',
      'user.edit', 'user.reset_password',
      ...permissions.filter(p => p.code.startsWith('assignment.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('emergency.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('theatre.')).map(p => p.code),
      ...permissions.filter(p => p.code.startsWith('carm.')).map(p => p.code),
      'leave.approve', 'shift.view', 'shift.create', 'shift.edit', 'shift.publish',
      ...permissions.filter(p => p.code.startsWith('report.')).map(p => p.code),
      'notification.view', 'notification.acknowledge'
    ],
    'Radiographer': [
      'assignment.view', 'assignment.accept', 'assignment.reject', 'assignment.complete',
      'leave.submit', 'shift.view', 'leave.view', 'notification.view', 'notification.acknowledge'
    ],
    'Theatre User': [
      'theatre.create', 'theatre.view', 'carm.view', 'notification.view', 'notification.acknowledge'
    ],
    'ER User': [
      'emergency.create', 'emergency.view', 'notification.view', 'notification.acknowledge'
    ],
    'Read Only Auditor': [
      'audit.view', 'report.view', 'report.export'
    ],
    'Reception': [ 'assignment.view' ],
    'Emergency': [ 'emergency.create', 'emergency.view' ],
    'Theatre': [ 'theatre.create', 'theatre.view' ],
    'Staff': [ 'assignment.view', 'assignment.accept', 'assignment.complete', 'shift.view' ]
  };

  for (const roleName of Object.keys(rolePermissionMaps)) {
    if (!createdRoles[roleName]) continue;
    const codes = rolePermissionMaps[roleName];
    for (const code of codes) {
      if (createdPermissions[code]) {
        await prisma.rolePermission.create({
          data: {
            roleId: createdRoles[roleName].id,
            permissionId: createdPermissions[code].id,
          },
        });
      }
    }
  }

  console.log('RolePermissions configured successfully.');

  // 6. Seed qualifications
  const qualifications = [
    { name: 'CT', description: 'Computed Tomography Certification', code: 'CT' },
    { name: 'MRI', description: 'Magnetic Resonance Imaging Certification', code: 'MRI' },
    { name: 'General X-Ray', description: 'General X-Ray Certification', code: 'GENERAL_X_RAY' },
    { name: 'Portable', description: 'Mobile / Portable X-Ray Certification', code: 'PORTABLE' },
    { name: 'C-Arm', description: 'Operating Room Surgical C-Arm Certification', code: 'C-ARM' },
    { name: 'Theatre', description: 'Operating Room Theatre Certification', code: 'THEATRE' },
    // Compatibility fallback for ultrasound/mammography if needed by old tests
    { name: 'Ultrasound', description: 'Ultrasound Certification', code: 'ULTRASOUND' },
    { name: 'Mammography', description: 'Mammography Certification', code: 'MAMMOGRAPHY' },
  ];

  const createdQualifications: Record<string, any> = {};
  for (const q of qualifications) {
    const qual = await prisma.qualification.create({ data: q });
    createdQualifications[q.code] = qual;
    console.log(`Created qualification: ${q.name} (${q.code})`);
  }

  // 7. Seed shifts
  const defaultShift = await prisma.shift.create({
    data: {
      name: 'Standard Morning Shift',
      startTime: new Date('1970-01-01T07:00:00Z'),
      endTime: new Date('1970-01-01T15:00:00Z'),
      durationHours: 8,
      shiftType: 'Regular',
      isSeasonal: false,
      isRamadan: false,
      notes: 'Standard weekday operating cycle',
    },
  });
  console.log('Created standard morning shift template.');

  // 7.1 Seed LeaveTypes
  const leaveTypes = [
    { name: 'Annual Leave', description: 'Paid annual leave entitlement' },
    { name: 'Sick Leave', description: 'Medical sick leave' },
    { name: 'Emergency Leave', description: 'Emergency personal leave' },
    { name: 'Study Leave', description: 'Educational and study leave' },
  ];
  for (const lt of leaveTypes) {
    await prisma.leaveType.create({ data: lt });
    console.log(`Created leave type: ${lt.name}`);
  }

  // 7.1.1 Seed Modalities
  const modalities = [
    { name: 'CT' },
    { name: 'MRI' },
    { name: 'Ultrasound' },
    { name: 'Mammography' },
    { name: 'X-Ray' },
    { name: 'Portable' },
    { name: 'C-Arm' },
  ];
  for (const m of modalities) {
    await prisma.modality.create({ data: m });
    console.log(`Created modality: ${m.name}`);
  }

  // 7.2 Seed ShiftTemplates (12-Hour Duty Cycles)
  const shiftTemplates = [
    {
      shiftName: '07:00 19:00',
      startTime: new Date('1970-01-01T07:00:00Z'),
      endTime: new Date('1970-01-01T19:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '08:00 20:00',
      startTime: new Date('1970-01-01T08:00:00Z'),
      endTime: new Date('1970-01-01T20:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '09:00 21:00',
      startTime: new Date('1970-01-01T09:00:00Z'),
      endTime: new Date('1970-01-01T21:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '10:00 22:00',
      startTime: new Date('1970-01-01T10:00:00Z'),
      endTime: new Date('1970-01-01T22:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '11:00 23:00',
      startTime: new Date('1970-01-01T11:00:00Z'),
      endTime: new Date('1970-01-01T23:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '12:00 00:00',
      startTime: new Date('1970-01-01T12:00:00Z'),
      endTime: new Date('1970-01-02T00:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '13:00 01:00',
      startTime: new Date('1970-01-01T13:00:00Z'),
      endTime: new Date('1970-01-02T01:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '14:00 02:00',
      startTime: new Date('1970-01-01T14:00:00Z'),
      endTime: new Date('1970-01-02T02:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '15:00 03:00',
      startTime: new Date('1970-01-01T15:00:00Z'),
      endTime: new Date('1970-01-02T03:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '16:00 04:00',
      startTime: new Date('1970-01-01T16:00:00Z'),
      endTime: new Date('1970-01-02T04:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '17:00 05:00',
      startTime: new Date('1970-01-01T17:00:00Z'),
      endTime: new Date('1970-01-02T05:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '18:00 06:00',
      startTime: new Date('1970-01-01T18:00:00Z'),
      endTime: new Date('1970-01-02T06:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '19:00 07:00',
      startTime: new Date('1970-01-01T19:00:00Z'),
      endTime: new Date('1970-01-02T07:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '20:00 08:00',
      startTime: new Date('1970-01-01T20:00:00Z'),
      endTime: new Date('1970-01-02T08:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '21:00 09:00',
      startTime: new Date('1970-01-01T21:00:00Z'),
      endTime: new Date('1970-01-02T09:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '22:00 10:00',
      startTime: new Date('1970-01-01T22:00:00Z'),
      endTime: new Date('1970-01-02T10:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '23:00 11:00',
      startTime: new Date('1970-01-01T23:00:00Z'),
      endTime: new Date('1970-01-02T11:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
    {
      shiftName: '00:00 12:00',
      startTime: new Date('1970-01-01T00:00:00Z'),
      endTime: new Date('1970-01-01T12:00:00Z'),
      durationHours: 12.0,
      active: true,
    },
  ];
  for (const st of shiftTemplates) {
    await prisma.shiftTemplate.create({ data: st });
    console.log(`Created shift template: ${st.shiftName}`);
  }

  // 8. Hashing password for seed users
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash('Password123!', salt);

  // 9. Seed Users & Staff registry
  const usersToSeed = [
    { username: 'admin', email: 'admin@radflow.com', roleName: 'Administrator', isActive: true, isLocked: false },
    { username: 'dept_admin', email: 'deptadmin@radflow.com', roleName: 'Department Administrator', isActive: true, isLocked: false },
    { username: 'supervisor', email: 'supervisor@radflow.com', roleName: 'Supervisor', isActive: true, isLocked: false },
    { username: 'reception_user', email: 'reception@radflow.com', roleName: 'Reception', isActive: true, isLocked: false },
    { username: 'er_user', email: 'er@radflow.com', roleName: 'ER User', isActive: true, isLocked: false },
    { username: 'theatre_user', email: 'theatre@radflow.com', roleName: 'Theatre User', isActive: true, isLocked: false },
    { username: 'radiographer', email: 'radiographer@radflow.com', roleName: 'Radiographer', isActive: true, isLocked: false },
    { username: 'auditor', email: 'auditor@radflow.com', roleName: 'Read Only Auditor', isActive: true, isLocked: false },
    { username: 'locked_user', email: 'locked@radflow.com', roleName: 'ER User', isActive: true, isLocked: true },
    { username: 'disabled_user', email: 'disabled@radflow.com', roleName: 'Theatre User', isActive: false, isLocked: false },
  ];

  for (const u of usersToSeed) {
    const user = await prisma.user.create({
      data: {
        username: u.username,
        email: u.email,
        passwordHash,
        roleId: createdRoles[u.roleName].id,
        isActive: u.isActive,
        isLocked: u.isLocked,
      },
    });
    console.log(`Created user: ${u.username} with role: ${u.roleName}`);

    // Link a Staff profile for the radiographer user
    if (u.username === 'radiographer') {
      const staffProfile = await prisma.staff.create({
        data: {
          employeeNumber: 'EMP-001',
          firstName: 'Jane',
          lastName: 'Doe',
          mobileNumber: '+966501234567',
          email: u.email,
          departmentId: createdDepartments['Radiology'].id,
          employmentStatus: 'Full-Time',
          userId: user.id,
          isActive: true,
          status: 'Active',
          availability: 'Available',
          activeShiftId: defaultShift.id,
          designation: 'Senior Radiographer',
          departmentName: 'Radiology',
          hireDate: new Date(),
        },
      });

      // Synchronize the other side of the 1-to-1 relation on the User record
      await prisma.user.update({
        where: { id: user.id },
        data: { staffId: staffProfile.id },
      });

      // Link composite staff qualifications: CT, MRI, C-Arm, and Portable
      const qualCodes = ['CT', 'MRI', 'C-ARM', 'PORTABLE'];
      for (const code of qualCodes) {
        if (createdQualifications[code]) {
          await prisma.staffQualification.create({
            data: {
              staffId: staffProfile.id,
              qualificationId: createdQualifications[code].id,
              validFrom: new Date(),
              validTo: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // Valid for 1 year
            },
          });
        }
      }
      console.log(`Created staff profile and qualifications for Jane Doe (radiographer).`);
    }
  }

  // 10. Seed SystemConfig absolute defaults
  const configs = [
    { configKey: 'RIS_ENABLED', configValue: 'false', key: 'RIS_ENABLED', value: 'false' },
    { configKey: 'HL7_ENABLED', configValue: 'false', key: 'HL7_ENABLED', value: 'false' },
    { configKey: 'ESCALATION_MINUTES', configValue: '30', key: 'ESCALATION_MINUTES', value: '30' },
    { configKey: 'REMINDER_INTERVAL', configValue: '5', key: 'REMINDER_INTERVAL', value: '5' },
    { configKey: 'REMINDER_INTERVAL_1', configValue: '5', key: 'REMINDER_INTERVAL_1', value: '5' },
    { configKey: 'REMINDER_INTERVAL_2', configValue: '10', key: 'REMINDER_INTERVAL_2', value: '10' },
    { configKey: 'REMINDER_INTERVAL_3', configValue: '15', key: 'REMINDER_INTERVAL_3', value: '15' },
    { configKey: 'NOTIFICATION_RETRY_COUNT', configValue: '3', key: 'NOTIFICATION_RETRY_COUNT', value: '3' },
    { configKey: 'ESCALATION_INTERVAL', configValue: '15', key: 'ESCALATION_INTERVAL', value: '15' },
  ];

  for (const c of configs) {
    await prisma.systemConfig.upsert({
      where: { key: c.key },
      update: c,
      create: c,
    });
    console.log(`Created system config: ${c.configKey}`);
  }

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
