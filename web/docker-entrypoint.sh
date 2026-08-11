#!/bin/sh

# Убедимся, что права на volume корректные, так как docker создает их от root
chown -R nextjs:nodejs /app/data

# Накатываем миграции от имени пользователя nextjs
su-exec nextjs npx prisma db push

# Запускаем Next.js от имени пользователя nextjs
exec su-exec nextjs node server.js
