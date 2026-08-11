import { prisma } from './src/lib/prisma.js';
prisma.channel.findMany().then(console.log).catch(console.error);
