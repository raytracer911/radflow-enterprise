import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import * as bcrypt from 'bcryptjs';
import { validateBR007 } from '../common/business-rules.validator';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          username: true,
          email: true,
          roleId: true,
          role: {
            select: {
              name: true,
            },
          },
          isActive: true,
          isLocked: true,
          failedLoginAttempts: true,
          lastLogin: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.user.count(),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        email: true,
        roleId: true,
        role: {
          select: {
            name: true,
          },
        },
        isActive: true,
        isLocked: true,
        failedLoginAttempts: true,
        lastLogin: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    return user;
  }

  async create(
    actorId: string | null,
    data: {
      username: string;
      email: string;
      passwordHash: string;
      roleId: string;
    },
    ipAddress?: string,
    deviceId?: string,
  ) {
    // Section 5 Username Validation
    if (
      !data.username ||
      data.username.length < 4 ||
      data.username.length > 50 ||
      !/^[a-zA-Z0-9\-_]+$/.test(data.username)
    ) {
      throw new BadRequestException(
        'Username must be alphanumeric and between 4 and 50 characters long.',
      );
    }
    // Check if role exists
    const role = await this.prisma.role.findUnique({
      where: { id: data.roleId },
    });
    if (!role) {
      throw new BadRequestException(
        `Role with ID ${data.roleId} does not exist`,
      );
    }

    // Check if username/email already exists
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ username: data.username }, { email: data.email }],
      },
    });
    if (existing) {
      throw new ConflictException('Username or email already exists');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(data.passwordHash, salt);

    const newUser = await this.prisma.user.create({
      data: {
        username: data.username,
        email: data.email,
        passwordHash,
        roleId: data.roleId,
        isActive: true,
        isLocked: false,
        passwordHistory: JSON.stringify([passwordHash]),
        passwordChangedAt: new Date(),
      },
      select: {
        id: true,
        username: true,
        email: true,
        roleId: true,
        isActive: true,
        isLocked: true,
        createdAt: true,
      },
    });

    const snapshot = {
      id: newUser.id,
      username: newUser.username,
      email: newUser.email,
      roleId: newUser.roleId,
      isActive: newUser.isActive,
      isLocked: newUser.isLocked,
    };

    await this.auditService.logEvent(
      'USER_CREATED',
      actorId,
      {
        userId: newUser.id,
        username: newUser.username,
        email: newUser.email,
        roleId: newUser.roleId,
      },
      `User profile for "${newUser.username}" created by Administrator.`,
      ipAddress,
      deviceId,
      null,
      snapshot,
    );

    return newUser;
  }

  async update(
    actorId: string | null,
    id: string,
    data: {
      username?: string;
      email?: string;
      passwordHash?: string;
      roleId?: string;
    },
    ipAddress?: string,
    deviceId?: string,
  ) {
    const original = await this.findOne(id);

    const updateData: any = {};

    if (data.username) {
      if (data.username !== original.username) {
        // Section 5 Username Validation
        if (
          data.username.length < 4 ||
          data.username.length > 50 ||
          !/^[a-zA-Z0-9\-_]+$/.test(data.username)
        ) {
          throw new BadRequestException(
            'Username must be alphanumeric and between 4 and 50 characters long.',
          );
        }
        const existing = await this.prisma.user.findUnique({
          where: { username: data.username },
        });
        if (existing) {
          throw new ConflictException('Username is already taken');
        }
      }
      updateData.username = data.username;
    }

    if (data.email) {
      if (data.email !== original.email) {
        const existing = await this.prisma.user.findUnique({
          where: { email: data.email },
        });
        if (existing) {
          throw new ConflictException('Email is already taken');
        }
      }
      updateData.email = data.email;
    }

    if (data.roleId) {
      const role = await this.prisma.role.findUnique({
        where: { id: data.roleId },
      });
      if (!role) {
        throw new BadRequestException(
          `Role with ID ${data.roleId} does not exist`,
        );
      }
      updateData.roleId = data.roleId;
    }

    if (data.passwordHash) {
      const passwordRegex =
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]).{12,}$/;
      if (!passwordRegex.test(data.passwordHash)) {
        throw new BadRequestException(
          'Password does not meet complexity requirements',
        );
      }

      const user = await this.prisma.user.findUnique({
        where: { id },
        select: { passwordHistory: true, passwordHash: true },
      });
      if (user) {
        let history: string[] = [];
        try {
          if (user.passwordHistory) {
            history = JSON.parse(user.passwordHistory);
          }
        } catch (e) {}

        for (const oldHash of history) {
          const match = await bcrypt.compare(data.passwordHash, oldHash);
          if (match) {
            throw new BadRequestException(
              'Password has been used recently. Please choose a different password.',
            );
          }
        }

        const salt = await bcrypt.genSalt(10);
        const newHash = await bcrypt.hash(data.passwordHash, salt);
        updateData.passwordHash = newHash;

        history.push(newHash);
        history = history.slice(-5);
        updateData.passwordHistory = JSON.stringify(history);
        updateData.passwordChangedAt = new Date();
      }
    }

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        username: true,
        email: true,
        roleId: true,
        isActive: true,
        isLocked: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const oldSnapshot = {
      id: original.id,
      username: original.username,
      email: original.email,
      roleId: original.roleId,
      isActive: original.isActive,
      isLocked: original.isLocked,
    };

    const newSnapshot = {
      id: updatedUser.id,
      username: updatedUser.username,
      email: updatedUser.email,
      roleId: updatedUser.roleId,
      isActive: updatedUser.isActive,
      isLocked: updatedUser.isLocked,
    };

    await this.auditService.logEvent(
      'USER_UPDATED',
      actorId,
      {
        userId: id,
        previous: {
          username: original.username,
          email: original.email,
          roleId: original.roleId,
        },
        updated: {
          username: updatedUser.username,
          email: updatedUser.email,
          roleId: updatedUser.roleId,
        },
      },
      `User profile for "${updatedUser.username}" updated by Administrator.`,
      ipAddress,
      deviceId,
      oldSnapshot,
      newSnapshot,
    );

    return updatedUser;
  }

  async deactivate(
    actorId: string | null,
    id: string,
    ipAddress?: string,
    deviceId?: string,
  ) {
    // BR-007 Validation
    await validateBR007(this.prisma, actorId);

    const original = await this.findOne(id);
    if (!original.isActive) {
      return original;
    }

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: { isActive: false },
      select: {
        id: true,
        username: true,
        email: true,
        isActive: true,
      },
    });

    await this.auditService.logEvent(
      'USER_DEACTIVATED',
      actorId,
      { userId: id, username: original.username },
      `User "${original.username}" deactivated by Administrator.`,
      ipAddress,
      deviceId,
      { id: original.id, isActive: original.isActive },
      { id: updatedUser.id, isActive: updatedUser.isActive },
    );

    return updatedUser;
  }

  async reactivate(
    actorId: string | null,
    id: string,
    ipAddress?: string,
    deviceId?: string,
  ) {
    // BR-007 Validation
    await validateBR007(this.prisma, actorId);

    const original = await this.findOne(id);
    if (original.isActive) {
      return original;
    }

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: { isActive: true },
      select: {
        id: true,
        username: true,
        email: true,
        isActive: true,
      },
    });

    await this.auditService.logEvent(
      'USER_REACTIVATED',
      actorId,
      { userId: id, username: original.username },
      `User "${original.username}" reactivated by Administrator.`,
      ipAddress,
      deviceId,
      { id: original.id, isActive: original.isActive },
      { id: updatedUser.id, isActive: updatedUser.isActive },
    );

    return updatedUser;
  }
}
