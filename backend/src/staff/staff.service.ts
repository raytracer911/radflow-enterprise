import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query?: {
    search?: string;
    sort?: string;
    department?: string;
    qualification?: string;
    active?: boolean;
  }) {
    const where: any = {};

    if (query) {
      if (query.active !== undefined) {
        where.isActive = query.active;
      }
      if (query.department) {
        where.departmentId = query.department;
      }
      if (query.qualification) {
        where.staffQualifications = {
          some: {
            qualificationId: query.qualification,
          },
        };
      }
      if (query.search) {
        where.OR = [
          { firstName: { contains: query.search, mode: 'insensitive' } },
          { lastName: { contains: query.search, mode: 'insensitive' } },
          { employeeNumber: { contains: query.search, mode: 'insensitive' } },
        ];
      }
    }

    let orderBy: any = { createdAt: 'desc' };
    if (query?.sort) {
      if (query.sort === 'full_name') {
        orderBy = [{ firstName: 'asc' }, { lastName: 'asc' }];
      } else if (query.sort === 'employee_number') {
        orderBy = { employeeNumber: 'asc' };
      } else if (query.sort === 'created_at') {
        orderBy = { createdAt: 'asc' };
      }
    }

    return this.prisma.staff.findMany({
      where,
      orderBy,
      include: {
        department: true,
        staffQualifications: {
          include: {
            qualification: true,
          },
        },
        user: {
          select: {
            id: true,
            username: true,
            email: true,
            role: true,
          },
        },
      },
    });
  }

  async findOne(id: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id },
      include: {
        department: true,
        staffQualifications: {
          include: {
            qualification: true,
          },
        },
        user: {
          select: {
            id: true,
            username: true,
            email: true,
            role: true,
          },
        },
      },
    });
    if (!staff) {
      throw new NotFoundException(`Staff profile with ID ${id} not found`);
    }
    return staff;
  }

  async create(data: {
    firstName?: string;
    lastName?: string;
    fullName?: string;
    mobileNumber?: string;
    mobile?: string;
    email?: string;
    userId?: string;
    employeeNumber?: string;
    departmentId?: string;
    employmentStatus?: string;
    designation?: string;
    departmentName?: string;
    hireDate?: string | Date;
  }) {
    let firstName = data.firstName;
    let lastName = data.lastName;
    if (!firstName && !lastName && data.fullName) {
      const parts = data.fullName.trim().split(/\s+/);
      firstName = parts[0] || 'Unknown';
      lastName = parts.slice(1).join(' ') || 'Staff';
    }
    firstName = firstName || 'Unknown';
    lastName = lastName || 'Staff';

    const mobileNumber = data.mobileNumber || data.mobile || '0000000000';
    const email = data.email || 'staff@company.com';
    const employeeNumber = data.employeeNumber || `EMP-${Date.now()}`;
    const employmentStatus = data.employmentStatus || 'Full-Time';

    let departmentId = data.departmentId;
    if (!departmentId) {
      const dept = await this.prisma.department.findFirst({
        where: { name: 'Radiology' },
      });
      departmentId = dept?.id || '';
    }

    if (data.userId) {
      const existingUser = await this.prisma.user.findUnique({
        where: { id: data.userId },
      });
      if (!existingUser) {
        throw new BadRequestException(
          `Associated user ID ${data.userId} does not exist`,
        );
      }
      const existingStaff = await this.prisma.staff.findUnique({
        where: { userId: data.userId },
      });
      if (existingStaff) {
        throw new ConflictException(
          `User ID ${data.userId} is already associated with another staff member`,
        );
      }
    }

    const newStaff = await this.prisma.staff.create({
      data: {
        employeeNumber,
        firstName,
        lastName,
        mobileNumber,
        email,
        departmentId,
        employmentStatus,
        userId: data.userId || null,
        isActive: true,
        status: 'Active',
        availability: 'Available',
        designation: data.designation || null,
        departmentName: data.departmentName || null,
        hireDate: data.hireDate ? new Date(data.hireDate) : null,
      },
      include: {
        department: true,
        staffQualifications: {
          include: {
            qualification: true,
          },
        },
      },
    });

    if (data.userId) {
      await this.prisma.user.update({
        where: { id: data.userId },
        data: { staffId: newStaff.id },
      });
    }

    return newStaff;
  }

  async update(
    id: string,
    data: {
      firstName?: string;
      lastName?: string;
      fullName?: string;
      mobileNumber?: string;
      mobile?: string;
      email?: string;
      availability?: string;
      status?: string;
      isActive?: boolean;
      employeeNumber?: string;
      departmentId?: string;
      employmentStatus?: string;
      designation?: string;
      departmentName?: string;
      hireDate?: string | Date;
    },
  ) {
    await this.findOne(id);

    const updateData: any = { ...data };

    if (data.fullName && !data.firstName && !data.lastName) {
      const parts = data.fullName.trim().split(/\s+/);
      updateData.firstName = parts[0] || 'Unknown';
      updateData.lastName = parts.slice(1).join(' ') || 'Staff';
    }

    if (data.mobile) {
      updateData.mobileNumber = data.mobile;
    }

    if (data.hireDate) {
      updateData.hireDate = new Date(data.hireDate);
    }

    delete updateData.fullName;
    delete updateData.mobile;

    return this.prisma.staff.update({
      where: { id },
      data: updateData,
      include: {
        department: true,
        staffQualifications: {
          include: {
            qualification: true,
          },
        },
      },
    });
  }

  // Soft delete rule: can never be permanently deleted
  async softDelete(
    id: string,
    reasonStatus: 'Retired' | 'Suspended' = 'Retired',
  ) {
    await this.findOne(id);
    return this.prisma.staff.update({
      where: { id },
      data: {
        isActive: false,
        status: reasonStatus,
        availability: 'Off Duty',
      },
      include: {
        department: true,
        staffQualifications: {
          include: {
            qualification: true,
          },
        },
      },
    });
  }

  // Hard permanent delete
  async hardDelete(id: string) {
    await this.findOne(id);
    // Delete linked qualifications first if cascade is not set
    await this.prisma.staffQualification.deleteMany({
      where: { staffId: id },
    });
    return this.prisma.staff.delete({
      where: { id },
    });
  }

  // Assign capability relation
  async assignQualification(staffId: string, qualificationId: string) {
    await this.findOne(staffId);

    const qual = await this.prisma.qualification.findUnique({
      where: { id: qualificationId },
    });
    if (!qual) {
      throw new NotFoundException(
        `Qualification with ID ${qualificationId} not found`,
      );
    }

    return this.prisma.staffQualification.upsert({
      where: {
        staffId_qualificationId: {
          staffId,
          qualificationId,
        },
      },
      create: {
        staffId,
        qualificationId,
      },
      update: {},
      include: {
        qualification: true,
      },
    });
  }

  // Remove capability relation
  async removeQualification(staffId: string, qualificationId: string) {
    await this.findOne(staffId);
    try {
      return await this.prisma.staffQualification.delete({
        where: {
          staffId_qualificationId: {
            staffId,
            qualificationId,
          },
        },
      });
    } catch (err) {
      throw new NotFoundException(
        `Qualification association not found for staff ID ${staffId} and qualification ID ${qualificationId}`,
      );
    }
  }

  async getDepartments() {
    return this.prisma.department.findMany({
      orderBy: { name: 'asc' },
    });
  }
}
