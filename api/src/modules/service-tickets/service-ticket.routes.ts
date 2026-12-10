import { Router } from 'express'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { z } from 'zod'
import type { InventoryEventMessage } from '../../events.js'
import { ApiError } from '../../http/errors.js'
import { requireAuthContext } from '../auth/auth-context.js'
import { dispatchFaultyUnit, returnServicedUnit } from './service-ticket.service.js'

const createTicketSchema = z.object({
  unitId: z.uuid(),
  serviceCentreLocationId: z.uuid(),
  description: z.string().trim().min(1).max(2000),
})

const returnTicketSchema = z.object({
  returnLocationId: z.uuid(),
})

type PublishEvent = (event: InventoryEventMessage) => Promise<void>

export function createServiceTicketRouter(db: PrismaClient, publish?: PublishEvent) {
  const router = Router()

  router.get('/', async (req, res) => {
    const { organizationId } = requireAuthContext(req)
    const tickets = await db.serviceTicket.findMany({
      where: { organizationId },
      include: { unit: true, serviceCentre: true, returnLocation: true },
      orderBy: { createdAt: 'desc' },
    })
    res.json({ tickets })
  })

  router.post('/', async (req, res) => {
    const auth = requireAuthContext(req)
    const input = createTicketSchema.parse(req.body)
    const ticket = await dispatchFaultyUnit(db, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      ...input,
    })
    await publish?.({
      type: 'service-ticket.updated',
      organizationId: auth.organizationId,
      unitId: ticket.unitId,
      state: 'IN_SERVICE',
    })
    res.status(201).json({ ticket })
  })

  router.patch('/:ticketId/return', async (req, res) => {
    const auth = requireAuthContext(req)
    const { returnLocationId } = returnTicketSchema.parse(req.body)
    const ticket = await returnServicedUnit(db, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      ticketId: req.params.ticketId,
      returnLocationId,
    })
    await publish?.({
      type: 'service-ticket.updated',
      organizationId: auth.organizationId,
      unitId: ticket.unitId,
      state: 'IN_STOCK',
    })
    res.json({ ticket })
  })

  router.get('/:ticketId', async (req, res) => {
    const { organizationId } = requireAuthContext(req)
    const ticket = await db.serviceTicket.findFirst({
      where: { id: req.params.ticketId, organizationId },
      include: { unit: true, serviceCentre: true, returnLocation: true },
    })
    if (!ticket) throw new ApiError(404, 'Service ticket not found')
    res.json({ ticket })
  })

  return router
}
