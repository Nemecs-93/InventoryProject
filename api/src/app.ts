import express from 'express'
import cors from 'cors'
import type { PrismaClient } from './generated/prisma/client.js'
import type { InventoryEventMessage } from './events.js'
import { errorHandler } from './http/error-handler.js'
import { requireAuthentication } from './modules/auth/auth.middleware.js'
import { createAuthRouter } from './modules/auth/auth.routes.js'
import { createCountsRouter } from './modules/counts/count.routes.js'
import { createInventoryRouter } from './modules/inventory/inventory.routes.js'
import { createOrganizationRouter } from './modules/orgs/org.routes.js'
import { createServiceTicketRouter } from './modules/service-tickets/service-ticket.routes.js'
import { prisma } from './lib/prisma.js'

type AppOptions = {
  db?: PrismaClient
  jwtSecret: string
  webOrigin?: string
  publish?: (event: InventoryEventMessage) => Promise<void>
}

export function createApp({
  db = prisma,
  jwtSecret,
  webOrigin = 'http://localhost:5173',
  publish,
}: AppOptions) {
  const app = express()
  app.use(cors({ origin: webOrigin }))
  app.use(express.json({ limit: '1mb' }))
  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }))

  app.use('/api/v1', requireAuthentication(db, jwtSecret))
  app.use('/api/v1/auth', createAuthRouter(db))
  app.use('/api/v1/organizations', createOrganizationRouter(db))
  app.use('/api/v1', createInventoryRouter(db, publish))
  app.use('/api/v1/counts', createCountsRouter(db))
  app.use('/api/v1/service-tickets', createServiceTicketRouter(db, publish))
  app.use('/api/counts', requireAuthentication(db, jwtSecret), createCountsRouter(db))

  app.use((_req, res) => res.status(404).json({ error: 'Route not found' }))
  app.use(errorHandler)
  return app
}
