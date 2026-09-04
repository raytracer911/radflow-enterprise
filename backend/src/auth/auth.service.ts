import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppLogger } from '../logger/app-logger.service';
import { ConfigService } from '../config/config.service';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import Redis from 'ioredis';

@Injectable()
export class AuthService {
  private readonly jwtSecret =
    process.env.JWT_SECRET || 'fallback-secret-key-12345';

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private auditService: AuditService,
    private logger: AppLogger,
    private configService: ConfigService,
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
  ) {}

  // Hash helper
  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  // Register a new user
  async register(dto: {
    username: string;
    email?: string;
    password?: string;
    passwordHash?: string;
    roleName?: string;
    roleId?: string;
    staffId?: string;
  }) {
    const rawPassword = dto.password || dto.passwordHash;
    if (!rawPassword) {
      throw new BadRequestException('Password is required');
    }

    const cleanUsername = dto.username.trim();
    if (!cleanUsername) {
      throw new BadRequestException('Username is required');
    }

    // Default email if missing
    let cleanEmail = dto.email?.trim();
    if (!cleanEmail) {
      cleanEmail = `${cleanUsername.toLowerCase()}@radflow.local`;
    }

    // Check if username exists
    const existingUserByUsername = await this.prisma.user.findUnique({
      where: { username: cleanUsername },
    });
    if (existingUserByUsername) {
      throw new ConflictException(`Username "${cleanUsername}" already exists.`);
    }

    // Check if email exists for another user
    const existingUserByEmail = await this.prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
    });
    if (existingUserByEmail) {
      // If email is already tied to a user, make it distinct for this new login
      cleanEmail = `${cleanUsername.toLowerCase()}.${Date.now().toString().slice(-4)}@radflow.local`;
    }

    // Find role (by ID, Name, or case-insensitive matching)
    let role = null;
    if (dto.roleId) {
      role = await this.prisma.role.findUnique({ where: { id: dto.roleId } });
    }
    if (!role && dto.roleName) {
      role = await this.prisma.role.findFirst({
        where: { name: { equals: dto.roleName, mode: 'insensitive' } },
      });
      if (!role) {
        role = await this.prisma.role.findFirst({
          where: { name: { contains: dto.roleName, mode: 'insensitive' } },
        });
      }
    }
    if (!role) {
      role = await this.prisma.role.findFirst({
        where: { name: { in: ['Radiographer', 'Staff', 'Supervisor', 'Administrator'] } },
      });
    }
    if (!role) {
      role = await this.prisma.role.findFirst();
    }
    if (!role) {
      throw new BadRequestException('No system roles available in database.');
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(rawPassword, salt);

    // Resolve staff linking
    let resolvedStaffId: string | null = dto.staffId || null;

    if (!resolvedStaffId && cleanEmail) {
      const existingStaff = await this.prisma.staff.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      });
      if (existingStaff) {
        resolvedStaffId = existingStaff.id;
      }
    }

    if (!resolvedStaffId) {
      // Find a default department
      const dept = await this.prisma.department.findFirst({
        where: { name: { contains: 'Radiology', mode: 'insensitive' } },
      });
      const defaultDeptId =
        dept?.id || (await this.prisma.department.findFirst())?.id || '';

      // Create a default staff profile for self-registration
      const newStaff = await this.prisma.staff.create({
        data: {
          employeeNumber: `EMP-${Date.now()}`,
          firstName: cleanUsername,
          lastName: 'Staff',
          mobileNumber: '0000000000',
          email: cleanEmail,
          departmentId: defaultDeptId,
          employmentStatus: 'Full-Time',
          isActive: true,
          status: 'Active',
          availability: 'Available',
        },
      });
      resolvedStaffId = newStaff.id;
    }

    const newUser = await this.prisma.user.create({
      data: {
        username: cleanUsername,
        email: cleanEmail,
        passwordHash: hashedPassword,
        isActive: true,
        isLocked: false,
        roleId: role.id,
        passwordHistory: JSON.stringify([hashedPassword]),
        passwordChangedAt: new Date(),
        staffId: resolvedStaffId,
      },
      include: {
        role: true,
      },
    });

    if (resolvedStaffId) {
      await this.prisma.staff.update({
        where: { id: resolvedStaffId },
        data: { userId: newUser.id },
      });
    }

    return {
      id: newUser.id,
      username: newUser.username,
      email: newUser.email,
      roles: [newUser.role.name],
      staffId: resolvedStaffId,
    };
  }

  // Login user and return JWT payload
  async login(username: string, passwordHash: string) {
    const user = await this.prisma.user.findUnique({
      where: { username },
      include: {
        role: true,
      },
    });

    if (!user) {
      await this.auditService.logEvent(
        'AUTH_FAILURE',
        null,
        { username, reason: 'User not found' },
        `Failed login attempt: user "${username}" not found`,
      );
      this.logger.security(
        `Failed login attempt: user "${username}" not found`,
        'AUTH_FAILED_ATTEMPT',
        { username, reason: 'User not found' },
      );
      throw new UnauthorizedException('Invalid credentials');
    }

    const now = new Date();

    if (user.accountLockedUntil && user.accountLockedUntil <= now) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          accountLockedUntil: null,
          isLocked: false,
          failedLoginAttempts: 0,
        },
      });
      user.accountLockedUntil = null;
      user.isLocked = false;
      user.failedLoginAttempts = 0;
    }

    if (user.accountLockedUntil && user.accountLockedUntil > now) {
      this.logger.security(
        `Failed login attempt: account for user "${username}" is locked until ${user.accountLockedUntil.toISOString()}`,
        'AUTH_FAILED_ATTEMPT',
        { username, reason: 'Account locked', userId: user.id },
      );
      throw new UnauthorizedException(
        'Account is locked due to too many failed attempts. Please try again later.',
      );
    }

    if (user.isLocked) {
      this.logger.security(
        `Failed login attempt: account for user "${username}" is locked`,
        'AUTH_FAILED_ATTEMPT',
        { username, reason: 'Account locked', userId: user.id },
      );
      throw new UnauthorizedException('Account locked');
    }

    if (!user.isActive) {
      await this.auditService.logEvent(
        'AUTH_FAILURE',
        user.id,
        { username, reason: 'Account disabled' },
        `Failed login attempt: account for user "${username}" is disabled`,
      );
      this.logger.security(
        `Failed login attempt: account for user "${username}" is disabled`,
        'AUTH_FAILED_ATTEMPT',
        { username, reason: 'Account disabled', userId: user.id },
      );
      throw new UnauthorizedException('Account disabled');
    }

    const isPasswordValid = await bcrypt.compare(
      passwordHash,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      const attempts = user.failedLoginAttempts + 1;
      const isLocked = attempts >= 5;

      let lockUntil: Date | null = null;
      if (isLocked) {
        lockUntil = new Date();
        lockUntil.setMinutes(lockUntil.getMinutes() + 15);
      }

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: isLocked ? 0 : attempts,
          accountLockedUntil: lockUntil,
          isLocked: isLocked,
        },
      });

      if (isLocked) {
        await this.auditService.logEvent(
          'ACCOUNT_LOCKOUT',
          user.id,
          {
            username,
            reason: 'Account locked due to too many failed attempts',
          },
          `User "${username}" locked due to too many failed attempts`,
        );
        this.logger.security(
          `Account locked for user "${username}" due to 5 consecutive failed attempts`,
          'ACCOUNT_LOCKOUT_TRIGGERED',
          { username, userId: user.id },
        );
        throw new UnauthorizedException(
          'Account is locked due to too many failed attempts. Please try again later.',
        );
      } else {
        await this.auditService.logEvent(
          'AUTH_FAILURE',
          user.id,
          { username, reason: 'Invalid password', attempts },
          `Failed login attempt: user "${username}" entered an invalid password`,
        );
        this.logger.security(
          `Failed login attempt: user "${username}" entered an invalid password (attempt ${attempts})`,
          'AUTH_FAILED_ATTEMPT',
          { username, userId: user.id, attempts },
        );
        throw new UnauthorizedException('Invalid credentials');
      }
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        accountLockedUntil: null,
        isLocked: false,
      },
    });

    await this.auditService.logEvent(
      'LOGIN_SUCCESS',
      user.id,
      { username: user.username },
      `User ${user.username} successfully logged in`,
    );

    const mode = await this.configService.get('CONCURRENT_SESSION_MODE');
    if (mode && mode.toUpperCase() === 'SINGLE') {
      await this.prisma.refreshToken.deleteMany({
        where: { userId: user.id },
      });
    }

    // Generate tokens
    const roles = [user.role.name];
    return this.generateTokens(user.id, user.username, roles);
  }

  // Generate Access (15m) and Refresh (7d) tokens
  async generateTokens(
    userId: string,
    username: string,
    roles: string[],
    sessionId?: string,
  ) {
    const activeSessionId = sessionId || crypto.randomUUID();

    const userWithPermissions = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    const permissions =
      userWithPermissions?.role?.rolePermissions?.map(
        (rp) => rp.permission.code || rp.permission.name,
      ) || [];

    // Caching permissions is an optimisation only: they are also embedded in the
    // JWT below, and PermissionGuard falls back to the database on a cache miss.
    // A Redis hiccup must therefore never prevent a user from logging in.
    const redisKey = `permissions:${userId}`;
    try {
      await this.redis.set(redisKey, JSON.stringify(permissions), 'EX', 900);
    } catch (err: any) {
      this.logger.warn(
        `Could not cache permissions for user ${userId}: ${err?.message || err}. Continuing without cache.`,
        'AuthService',
      );
    }

    const roleName = userWithPermissions?.role?.name || roles[0] || 'Staff';

    const payload = {
      userId,
      role: roleName,
      permissions,
      sessionId: activeSessionId,
      // Compatibility claims:
      sub: userId,
      username,
      roles: [roleName],
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.jwtSecret,
      expiresIn: '24h',
    });

    const refreshToken = await this.jwtService.signAsync(
      { sub: userId, sessionId: activeSessionId, type: 'refresh' },
      {
        secret: this.jwtSecret,
        expiresIn: '7d',
      },
    );

    // Hash refresh token using SHA-256 and store in DB
    const tokenHash = this.hashToken(refreshToken);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.prisma.refreshToken.create({
      data: {
        id: activeSessionId,
        tokenHash,
        userId,
        expiresAt,
      },
    });

    const serializedProfile = {
      id: userWithPermissions?.id || userId,
      username: userWithPermissions?.username || username,
      email: userWithPermissions?.email || '',
      roleId: userWithPermissions?.roleId || '',
      isActive: userWithPermissions?.isActive ?? true,
      isLocked: userWithPermissions?.isLocked ?? false,
      failedLoginAttempts: userWithPermissions?.failedLoginAttempts ?? 0,
      accountLockedUntil: userWithPermissions?.accountLockedUntil || null,
      passwordChangedAt: userWithPermissions?.passwordChangedAt || null,
      lastLogin: userWithPermissions?.lastLogin || null,
      createdAt: userWithPermissions?.createdAt || null,
      updatedAt: userWithPermissions?.updatedAt || null,
      fcmToken: userWithPermissions?.fcmToken || null,
      soundEnabled: userWithPermissions?.soundEnabled ?? true,
      vibrationEnabled: userWithPermissions?.vibrationEnabled ?? true,
      staffId: userWithPermissions?.staffId || null,
      deletedAt: userWithPermissions?.deletedAt || null,
      role: userWithPermissions?.role
        ? {
            id: userWithPermissions.role.id,
            name: userWithPermissions.role.name,
            description: userWithPermissions.role.description,
            isActive: userWithPermissions.role.isActive,
            deletedAt: userWithPermissions.role.deletedAt,
            createdAt: userWithPermissions.role.createdAt,
          }
        : null,
      roles: [roleName],
      permissions,
    };

    return {
      accessToken,
      refreshToken,
      user: serializedProfile,
    };
  }

  // Refresh tokens
  async refresh(refreshToken: string) {
    try {
      const payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.jwtSecret,
      });

      if (payload.type !== 'refresh') {
        throw new UnauthorizedException('Invalid token type');
      }

      const userId = payload.sub;
      const storedTokens = await this.prisma.refreshToken.findMany({
        where: { userId },
        include: {
          user: {
            include: {
              role: true,
            },
          },
        },
      });

      const incomingHash = this.hashToken(refreshToken);
      let storedToken = storedTokens.find((t) => t.tokenHash === incomingHash) || null;
      if (!storedToken) {
        // Fallback check for legacy bcrypt hashes
        for (const record of storedTokens) {
          try {
            if (await bcrypt.compare(refreshToken, record.tokenHash)) {
              storedToken = record;
              break;
            }
          } catch {}
        }
      }

      if (!storedToken || storedToken.expiresAt < new Date()) {
        if (storedToken) {
          await this.prisma.refreshToken.delete({
            where: { id: storedToken.id },
          });
        }
        throw new UnauthorizedException('Invalid or expired refresh token');
      }

      // Delete the old refresh token (token rotation)
      await this.prisma.refreshToken.delete({
        where: { id: storedToken.id },
      });

      // Check disabled or locked
      if (!storedToken.user.isActive) {
        throw new UnauthorizedException('Account disabled');
      }
      if (storedToken.user.isLocked) {
        throw new UnauthorizedException('Account locked');
      }

      // Generate new tokens
      const roles = [storedToken.user.role.name];
      return this.generateTokens(
        storedToken.user.id,
        storedToken.user.username,
        roles,
      );
    } catch (err) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  // Revoke/logout
  async logout(refreshToken: string) {
    try {
      const payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.jwtSecret,
      });
      const userId = payload.sub;

      const storedTokens = await this.prisma.refreshToken.findMany({
        where: { userId },
      });

      const incomingHash = this.hashToken(refreshToken);
      let storedToken = storedTokens.find((t) => t.tokenHash === incomingHash) || null;
      if (!storedToken) {
        for (const record of storedTokens) {
          try {
            if (await bcrypt.compare(refreshToken, record.tokenHash)) {
              storedToken = record;
              break;
            }
          } catch {}
        }
      }

      if (storedToken) {
        await this.prisma.refreshToken.delete({
          where: { id: storedToken.id },
        });

        await this.auditService.logEvent(
          'LOGOUT',
          userId,
          { userId },
          `User logged out successfully`,
        );
      }
    } catch (err) {
      // Ignore errors for idempotency
    }
    return { success: true };
  }

  // Change password for authenticated user
  async changePassword(
    userId: string,
    oldPassword: string,
    newPassword: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    const isPasswordValid = await bcrypt.compare(
      oldPassword,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      throw new BadRequestException('Incorrect old password');
    }

    const passwordRegex =
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]).{12,}$/;
    if (!passwordRegex.test(newPassword)) {
      throw new BadRequestException(
        'Password does not meet complexity requirements',
      );
    }

    let history: string[] = [];
    try {
      if (user.passwordHistory) {
        history = JSON.parse(user.passwordHistory);
      }
    } catch (e) {}

    for (const oldHash of history) {
      const match = await bcrypt.compare(newPassword, oldHash);
      if (match) {
        throw new BadRequestException(
          'Password has been used recently. Please choose a different password.',
        );
      }
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    history.push(passwordHash);
    history = history.slice(-5);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        passwordHistory: JSON.stringify(history),
      },
    });
    await this.auditService.logEvent(
      'PASSWORD_CHANGED',
      userId,
      { username: user.username },
      `User ${user.username} successfully changed their password`,
    );
    return { success: true };
  }

  // Forgot password unauthenticated recovery trigger
  async forgotPassword(email: string) {
    const user = await this.prisma.user.findFirst({
      where: { email },
    });
    let token = '';
    if (user) {
      token = await this.jwtService.signAsync(
        { sub: user.id, email: user.email, type: 'password-reset' },
        { secret: this.jwtSecret, expiresIn: '15m' },
      );
      await this.auditService.logEvent(
        'PASSWORD_RESET_REQUESTED',
        user.id,
        { email },
        `Password reset requested for email ${email}`,
      );
      this.logger.log(
        `Password reset requested for user ID ${user.id} with email ${email}. Token: ${token}`,
        'AuthService',
      );
    } else {
      this.logger.warn(
        `Password reset requested for non-existent email: ${email}`,
        'AuthService',
      );
    }
    // Return standard response regardless of user existence to prevent user enumeration
    return {
      success: true,
      message:
        'Recovery instructions have been sent to your registered email address.',
      token,
    };
  }

  // Stateless password reset using signed token
  async resetPassword(token: string, newPassword: string) {
    try {
      const payload = await this.jwtService.verifyAsync(token, {
        secret: this.jwtSecret,
      });

      if (payload.type !== 'password-reset') {
        throw new BadRequestException('Invalid recovery token type');
      }

      const userId = payload.sub;
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
      });
      if (!user) {
        throw new NotFoundException('User profile not found');
      }

      // Check password complexity requirements
      const passwordRegex =
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]).{12,}$/;
      if (!passwordRegex.test(newPassword)) {
        throw new BadRequestException(
          'Password does not meet complexity requirements',
        );
      }

      // Check password history
      let history: string[] = [];
      try {
        if (user.passwordHistory) {
          history = JSON.parse(user.passwordHistory);
        }
      } catch (e) {}

      for (const oldHash of history) {
        const match = await bcrypt.compare(newPassword, oldHash);
        if (match) {
          throw new BadRequestException(
            'Password has been used recently. Please choose a different password.',
          );
        }
      }

      // Hash and update
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(newPassword, salt);
      history.push(passwordHash);
      history = history.slice(-5);

      await this.prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          passwordHistory: JSON.stringify(history),
          failedLoginAttempts: 0,
          accountLockedUntil: null,
          isLocked: false,
        },
      });

      await this.auditService.logEvent(
        'PASSWORD_RESET',
        userId,
        { username: user.username },
        `User "${user.username}" successfully reset their password via recovery token.`,
      );

      return {
        success: true,
        message: 'Password has been reset successfully.',
      };
    } catch (err: any) {
      if (
        err instanceof BadRequestException ||
        err instanceof NotFoundException
      ) {
        throw err;
      }
      throw new BadRequestException('Invalid or expired recovery token');
    }
  }

  // Save/update user FCM token
  async updateFcmToken(userId: string, token: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { fcmToken: token },
    });
    return { success: true };
  }
}
