import { prisma } from '../src/lib/prisma'

async function main() {
  const channels = [
    {
      name: 'Maydan LinkedIn',
      platform: 'LINKEDIN',
      userId: 'user_1',
      n8nTargetId: 'linkedin_maydan'
    },
    {
      name: 'Diana LinkedIn',
      platform: 'LINKEDIN',
      userId: 'user_2',
      n8nTargetId: 'linkedin_diana'
    },
    {
      name: 'MixAI LinkedIn',
      platform: 'LINKEDIN',
      userId: 'user_3',
      n8nTargetId: 'linkedin_mixai'
    },
    {
      name: 'MixAI Telegram',
      platform: 'TELEGRAM',
      userId: 'user_3',
      n8nTargetId: 'telegram_mixai'
    },
    {
      name: 'MixAI X',
      platform: 'X',
      userId: 'user_3',
      n8nTargetId: 'x_mixai'
    }
  ]

  console.log('Seeding channels...')

  for (const channel of channels) {
    await prisma.channel.upsert({
      where: { n8nTargetId: channel.n8nTargetId },
      update: {},
      create: channel
    })
  }

  console.log('Seeding completed!')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
