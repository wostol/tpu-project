import { Test, type TestingModule } from '@nestjs/testing'
import { BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { ConfigService } from '@nestjs/config'
import * as bcrypt from 'bcrypt'
import { AuthService } from './auth.service'
import { PrismaService } from '../prisma/prisma.service'
import { TpuOauthService } from './tpu-oauth.service'
import { AdminEmailsService } from '../admin-emails/admin-emails.service'

describe('AuthService', () => {
  let service: AuthService
  let prisma: any
  let tpuOauth: any
  let adminEmailsService: any
  let configService: any
  let jwtService: any

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
    }
    tpuOauth = {
      isConfigured: jest.fn().mockReturnValue(true),
      exchangeCodeForToken: jest.fn(),
      getUserInfo: jest.fn(),
      transformTpuUser: jest.fn(),
    }
    adminEmailsService = {
      isWhitelisted: jest.fn(),
    }
    configService = {
      get: jest.fn((key: string) => {
        if (key === 'adminEmails') return ['admin@tpu.ru']
        if (key === 'tpu') return { redirectUri: 'http://localhost:5173' }
        if (key === 'jwt.accessSecret') return 'secret'
        if (key === 'jwt.refreshSecret') return 'refresh-secret'
        if (key === 'jwt.accessTtl') return '15m'
        if (key === 'jwt.refreshTtl') return '7d'
        return null
      }),
    }
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('token'),
      verifyAsync: jest.fn(),
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: configService },
        { provide: TpuOauthService, useValue: tpuOauth },
        { provide: AdminEmailsService, useValue: adminEmailsService },
      ],
    }).compile()

    service = module.get<AuthService>(AuthService)
  })

  describe('testLogin', () => {
    it('пускает ADMIN с верным паролем', async () => {
      const hash = await bcrypt.hash('pass123', 10)
      prisma.user.findUnique.mockResolvedValue({
        id: 1, email: 'admin@tpu.ru', passwordHash: hash, role: { code: 'ADMIN' },
        firstName: 'A', lastName: 'B', middleName: null,
      })

      const result = await service.testLogin('admin@tpu.ru', 'pass123')

      expect(result.user.email).toBe('admin@tpu.ru')
      expect(result.accessToken).toBe('token')
    })

    it('бросает 403 для USER', async () => {
      const hash = await bcrypt.hash('pass123', 10)
      prisma.user.findUnique.mockResolvedValue({
        id: 2, email: 'user@tpu.ru', passwordHash: hash, role: { code: 'USER' },
        firstName: 'A', lastName: 'B', middleName: null,
      })

      await expect(service.testLogin('user@tpu.ru', 'pass123')).rejects.toThrow(ForbiddenException)
    })
  })

  describe('tpuLogin', () => {
    const tpuToken = { access_token: 'tok', token_type: 'Bearer' }
    const tpuRaw = {}
    const tpuTransformed = {
      email: 'new@tpu.ru', firstName: 'New', lastName: 'Admin',
    }

    beforeEach(() => {
      tpuOauth.exchangeCodeForToken.mockResolvedValue(tpuToken)
      tpuOauth.getUserInfo.mockResolvedValue(tpuRaw)
      tpuOauth.transformTpuUser.mockReturnValue(tpuTransformed)
    })

    it('бросает 503 если TPU OAuth не сконфигурирован', async () => {
      tpuOauth.isConfigured.mockReturnValue(false)
      await expect(service.tpuLogin('c', 'v')).rejects.toThrow(ServiceUnavailableException)
    })

    it('пускает email из ADMIN_EMAILS env', async () => {
      tpuOauth.transformTpuUser.mockReturnValue({ email: 'admin@tpu.ru', firstName: 'A', lastName: 'B' })
      prisma.user.findUnique.mockResolvedValue(null)
      prisma.user.create.mockResolvedValue({ id: 1, email: 'admin@tpu.ru', role: { code: 'ADMIN' }, firstName: 'A', lastName: 'B', middleName: null })
      adminEmailsService.isWhitelisted.mockResolvedValue(false)

      const result = await service.tpuLogin('c', 'v')
      expect(result.user.role).toBe('ADMIN')
    })

    it('пускает email из whitelist AdminEmail', async () => {
      // env не содержит new@tpu.ru
      adminEmailsService.isWhitelisted.mockResolvedValue(true)
      prisma.user.findUnique.mockResolvedValue(null)
      prisma.user.create.mockResolvedValue({ id: 5, email: 'new@tpu.ru', role: { code: 'ADMIN' }, firstName: 'New', lastName: 'Admin', middleName: null })

      const result = await service.tpuLogin('c', 'v')
      expect(result.user.role).toBe('ADMIN')
      expect(adminEmailsService.isWhitelisted).toHaveBeenCalledWith('new@tpu.ru')
    })

    it('пускает если user.role уже ADMIN', async () => {
      adminEmailsService.isWhitelisted.mockResolvedValue(false)
      prisma.user.findUnique.mockResolvedValue({ id: 3, email: 'new@tpu.ru', role: { code: 'ADMIN' }, firstName: 'New', lastName: 'Admin', middleName: null })
      prisma.user.update.mockResolvedValue({ id: 3, email: 'new@tpu.ru', role: { code: 'ADMIN' }, firstName: 'New', lastName: 'Admin', middleName: null })

      const result = await service.tpuLogin('c', 'v')
      expect(result.user.role).toBe('ADMIN')
    })

    it('бросает 403 если email нигде не разрешён', async () => {
      adminEmailsService.isWhitelisted.mockResolvedValue(false)
      prisma.user.findUnique.mockResolvedValue({ id: 4, email: 'new@tpu.ru', role: { code: 'USER' }, firstName: 'New', lastName: 'Admin', middleName: null })

      await expect(service.tpuLogin('c', 'v')).rejects.toThrow(ForbiddenException)
    })
  })
})
