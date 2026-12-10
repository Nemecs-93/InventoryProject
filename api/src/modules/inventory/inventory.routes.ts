import { Router } from 'express'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { SaleCondition, UnitState } from '../../generated/prisma/enums.js'
import { z } from 'zod'
import type { InventoryEventMessage } from '../../events.js'
import { ApiError } from '../../http/errors.js'
import { requireAuthContext } from '../auth/auth-context.js'
import { transitionUnit } from './inventory.service.js'

const createUnitSchema = z.object({
  itemId: z.uuid(),
  locationId: z.uuid(),
  serialNumber: z.string().trim().min(1).max(128).transform((value) => value.toUpperCase()).optional(),
  imei: z.string().regex(/^\d{15}$/).optional(),
}).refine((value) => value.serialNumber || value.imei, {
  message: 'A serial number or IMEI is required',
})

const transitionSchema = z.object({
  state: z.enum(UnitState),
  locationId: z.uuid(),
  saleCondition: z.enum(SaleCondition).optional(),
})

type PublishEvent = (event: InventoryEventMessage) => Promise<void>

export function createInventoryRouter(db: PrismaClient, publish?: PublishEvent) {
  const router = Router()

  router.get('/units', async (req, res) => {
    const { organizationId } = requireAuthContext(req)
    const units = await db.unit.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: { item: true, location: true },
    })
    res.json({ units })
  })

  router.post('/units', async (req, res) => {
    const auth = requireAuthContext(req)
    const input = createUnitSchema.parse(req.body)
    const [item, location] = await Promise.all([
      db.item.findFirst({
        where: { id: input.itemId, organizationId: auth.organizationId },
      }),
      db.location.findFirst({
        where: { id: input.locationId, organizationId: auth.organizationId },
      }),
    ])
    if (!item) throw new ApiError(404, 'Item not found')
    if (!location) throw new ApiError(404, 'Location not found')
    if (item.tracksIdentity && !input.serialNumber && !input.imei) {
      throw new ApiError(400, 'This item requires a serial number or IMEI')
    }

    const unit = await db.unit.create({
      data: {
        organizationId: auth.organizationId,
        itemId: item.id,
        locationId: location.id,
        serialNumber: input.serialNumber,
        imei: input.imei,
      },
    })
    res.status(201).json({ unit })
  })

  router.get('/units/:unitId', async (req, res) => {
    const { organizationId } = requireAuthContext(req)
    const unit = await db.unit.findFirst({
      where: { id: req.params.unitId, organizationId },
      include: { item: true, location: true },
    })
    if (!unit) throw new ApiError(404, 'Unit not found')
    res.json({ unit })
  })

  router.patch('/units/:unitId/state', async (req, res) => {
    const auth = requireAuthContext(req)
    const transition = transitionSchema.parse(req.body)
    const unit = await transitionUnit(db, {
      organizationId: auth.organizationId,
      unitId: req.params.unitId,
      actorUserId: auth.userId,
      transition,
    })
    await publish?.({
      type: 'inventory.updated',
      organizationId: auth.organizationId,
      unitId: unit.id,
      state: unit.state,
    })
    res.json({ unit })
  })

  return router
}
