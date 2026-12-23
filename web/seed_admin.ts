import { PrismaClient } from '@prisma/client'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import bcrypt from 'bcryptjs'

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL || 'file:./dev.db',
})
const prisma = new PrismaClient({ adapter })

async function main() {
  const username = 'maydan'
  const password = process.env.ADMIN_PASSWORD
  if (!password || password.length < 12) {
    throw new Error('Задайте ADMIN_PASSWORD (не короче 12 символов)')
  }
  
  // Check if admin already exists
  const existingAdmin = await prisma.user.findUnique({
    where: { username }
  })

  if (existingAdmin) {
    console.log(`Admin user '${username}' already exists.`)
    return
  }

  const hashedPassword = await bcrypt.hash(password, 10)

  await prisma.user.create({
    data: {
      username,
      password: hashedPassword,
      role: 'ADMIN'
    }
  })

  console.log(`Admin user '${username}' created successfully.`)
}

main()
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
