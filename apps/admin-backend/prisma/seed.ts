import { PrismaClient } from '@prisma/client'
import * as bcrypt from 'bcrypt'

/**
 * Seed для admin-backend.
 * Создаёт тестового админа (email + пароль) и несколько справочников
 * (уровни Lion) — чтобы сразу можно было логиниться и работать с /api/*.
 *
 * Запуск:
 *   npm --workspace apps/admin-backend run prisma:seed
 */

const prisma = new PrismaClient()

async function main(): Promise<void> {
  const adminEmail = 'admin@tpu.ru'
  const adminPassword = 'admin12345'

  const existingAdmin = await prisma.user.findUnique({
    include: { role: true },
    where: { email: adminEmail },
  })

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 10)
    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        firstName: 'Admin',
        lastName: 'TPU',
        role: { connect: { code: 'ADMIN' } },
      },
    })
    console.log(`✓ Seeded admin: ${adminEmail} / ${adminPassword}`)
  } else if (existingAdmin.role.code !== 'ADMIN') {
    await prisma.user.update({
      where: { email: adminEmail },
      data: { role: { connect: { code: 'ADMIN' } } },
    })
    console.log(`✓ Promoted existing user ${adminEmail} → ADMIN`)
  } else {
    console.log(`• Admin ${adminEmail} already exists`)
  }

  const levelCount = await prisma.level.count()
  if (levelCount === 0) {
    await prisma.level.createMany({
      data: [
        { code: 'level_0', name: 'Львёнок', minPoints: 0, bonusPercent: 2, color: '#FFD700', prize: 'Ручка' },
        { code: 'level_100', name: 'Бронзовый лев', minPoints: 100, bonusPercent: 7, color: '#CD7F32', prize: 'Блокнот' },
        { code: 'level_500', name: 'Серебряный лев', minPoints: 500, bonusPercent: 10, color: '#C0C0C0', prize: 'Сумка' },
        { code: 'level_1000', name: 'Золотой лев', minPoints: 1000, bonusPercent: 15, color: '#FFD700', prize: 'Футболка' },
        { code: 'level_2000', name: 'Платиновый лев', minPoints: 2000, bonusPercent: 17, color: '#E5E4E2', prize: 'Толстовка' },
        { code: 'level_5000', name: 'Сибирский лев', minPoints: 5000, bonusPercent: 20, color: '#FF6B35', prize: 'Легенда' },
      ],
    })
    console.log('✓ Seeded 6 Lion levels')
  } else {
    console.log(`• Levels already seeded (${levelCount})`)
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error('Seed failed:', e)
    await prisma.$disconnect()
    process.exit(1)
  })
