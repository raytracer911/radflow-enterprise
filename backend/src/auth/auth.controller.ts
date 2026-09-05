import {
  Controller,
  Post,
  Put,
  Body,
  Req,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { Public } from './decorators/public.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsEmail,
  IsOptional,
  MinLength,
  Matches,
} from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'admin', description: 'The username of the user' })
  @IsNotEmpty()
  @IsString()
  username: string;

  @ApiProperty({
    example: 'Password123!',
    description: 'The raw password of the user',
  })
  @IsNotEmpty()
  @IsString()
  password: string;
}

export class RegisterDto {
  @ApiProperty({ example: 'newuser', description: 'The desired username' })
  @IsNotEmpty()
  @IsString()
  username: string;

  @ApiProperty({
    example: 'user@radflow.com',
    description: 'The user email address',
    required: false,
  })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ example: 'Password123!', description: 'The raw password', required: false })
  @IsOptional()
  @IsString()
  password?: string;

  @ApiProperty({ example: 'Password123!', description: 'The raw password (alternative)', required: false })
  @IsOptional()
  @IsString()
  passwordHash?: string;

  @ApiProperty({ example: 'Radiographer', description: 'The role name to assign', required: false })
  @IsOptional()
  @IsString()
  roleName?: string;

  @ApiProperty({ example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d', description: 'The role UUID', required: false })
  @IsOptional()
  @IsString()
  roleId?: string;

  @ApiProperty({ example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d', description: 'Staff UUID to link', required: false })
  @IsOptional()
  @IsString()
  staffId?: string;
}

export class RefreshDto {
  @ApiProperty({ description: 'The active refresh token to rotate' })
  @IsNotEmpty()
  @IsString()
  refreshToken: string;
}

export class LogoutDto {
  @ApiProperty({ description: 'The active refresh token to revoke' })
  @IsNotEmpty()
  @IsString()
  refreshToken: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'Password123!', description: 'The current password' })
  @IsNotEmpty()
  @IsString()
  oldPassword: string;

  @ApiProperty({ example: 'NewPassword123!', description: 'The new password' })
  @IsNotEmpty()
  @IsString()
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]).{12,}$/,
    {
      message:
        'Password must be at least 12 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.',
    },
  )
  newPassword: string;
}

export class ForgotPasswordDto {
  @ApiProperty({
    example: 'user@radflow.com',
    description: 'The registered email address',
  })
  @IsNotEmpty()
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({
    description: 'The password reset token received via recovery email',
  })
  @IsNotEmpty()
  @IsString()
  token: string;

  @ApiProperty({
    example: 'NewPassword123!',
    description: 'The new password to set',
  })
  @IsNotEmpty()
  @IsString()
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]).{12,}$/,
    {
      message:
        'Password must be at least 12 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.',
    },
  )
  newPassword: string;
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({ summary: 'Authenticate user with username and password' })
  @ApiResponse({
    status: 200,
    description: 'User successfully authenticated, returns tokens',
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid credentials or locked/disabled account',
  })
  async login(@Body() loginDto: LoginDto & { passwordHash?: string }) {
    const password = loginDto.password || loginDto.passwordHash;
    if (!loginDto.username || !password) {
      throw new BadRequestException('Username and password are required');
    }
    return this.authService.login(loginDto.username, password);
  }

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register a new user (admin restricted/internal use)',
  })
  @ApiResponse({ status: 201, description: 'User successfully registered' })
  @ApiResponse({ status: 400, description: 'Invalid input parameters' })
  @ApiResponse({ status: 409, description: 'Username or email already exists' })
  async register(@Body() registerDto: RegisterDto) {
    const rawPassword = registerDto.password || registerDto.passwordHash;
    if (!rawPassword) {
      throw new BadRequestException('Password is required (password or passwordHash)');
    }
    if (rawPassword.length < 12) {
      throw new BadRequestException('Password must be at least 12 characters long.');
    }
    return this.authService.register({
      username: registerDto.username,
      email: registerDto.email,
      password: rawPassword,
      passwordHash: rawPassword,
      roleName: registerDto.roleName,
      roleId: registerDto.roleId,
      staffId: registerDto.staffId,
    });
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate and renew access and refresh tokens' })
  @ApiResponse({ status: 200, description: 'Tokens successfully rotated' })
  @ApiResponse({ status: 401, description: 'Invalid or expired refresh token' })
  async refresh(@Body() refreshDto: RefreshDto) {
    return this.authService.refresh(refreshDto.refreshToken);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  @ApiOperation({
    summary: 'Revoke and delete the refresh token, ending the session',
  })
  @ApiResponse({ status: 200, description: 'User successfully logged out' })
  async logout(@Body() logoutDto: LogoutDto) {
    return this.authService.logout(logoutDto.refreshToken);
  }

  @HttpCode(HttpStatus.OK)
  @Post('change-password')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change the password of the currently authenticated user',
  })
  @ApiResponse({ status: 200, description: 'Password changed successfully' })
  @ApiResponse({
    status: 400,
    description: 'Incorrect current password or weak new password',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized session' })
  async changePassword(
    @Req() req: any,
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    const userId = req.user?.sub;
    if (!userId) {
      throw new UnauthorizedException('Authentication session required');
    }
    return this.authService.changePassword(
      userId,
      changePasswordDto.oldPassword,
      changePasswordDto.newPassword,
    );
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('forgot-password')
  @ApiOperation({ summary: 'Trigger account recovery parameters' })
  @ApiResponse({
    status: 200,
    description: 'Recovery instructions triggered successfully',
  })
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    return this.authService.forgotPassword(forgotPasswordDto.email);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('reset-password')
  @ApiOperation({ summary: 'Reset user password using reset token' })
  @ApiResponse({ status: 200, description: 'Password reset successfully' })
  @ApiResponse({ status: 400, description: 'Invalid token or weak password' })
  async resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
    return this.authService.resetPassword(
      resetPasswordDto.token,
      resetPasswordDto.newPassword,
    );
  }

  @Put('fcm-token')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update the user push notification token' })
  @ApiResponse({ status: 200, description: 'Token updated successfully' })
  async updateFcmToken(@Req() req: any, @Body() body: { token: string }) {
    const userId = req.user?.sub;
    if (!userId) {
      throw new UnauthorizedException('User session required');
    }
    return this.authService.updateFcmToken(userId, body.token);
  }
}
