import { Router } from 'express'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { z } from 'zod'
import { ApiError } from '../../http/errors.js'
import { requireAuthContext } from '../auth/auth-context.js'
import { approveCount, rejectCount, submitCount } from './count.service.js'

const submitCountSchema = z.object({
  siteId: z.uuid(),
  itemId: z.uuid(),
  countedQuantity: z.number().int().nonnegative(),
  unitIdentifiers: z.array(z.string().trim().min(1).max(128).transform((value) => value.toUpperCase()))
    .optional(),
}).superRefine((value, context) => {
  if (!value.unitIdentifiers) return
  const seen = new Set<string>()
  value.unitIdentifiers.forEach((identifier, index) => {
    if (seen.has(identifier)) {
      context.addIssue({
        code: 'custom',
        path: ['unitIdentifiers', index],
        message: 'Unit identifiers must be unique',
      })
    }
    seen.add(identifier)
  })
})

const countIdSchema = z.uuid()

export function createCountsRouter(db: PrismaClient) {
  const router = Router()

  router.get('/', async (req, res) => {
    const { organizationId } = requireAuthContext(req)
    const counts = await db.count.findMany({
      where: { organizationId },
      include: { item: true, site: true, movement: true },
      orderBy: { createdAt: 'desc' },
    })
    res.json({ counts })
  })

  router.post('/', async (req, res) => {
    const auth = requireAuthContext(req)
    const input = submitCountSchema.parse(req.body)
    const count = await submitCount(db, {
      organizationId: auth.organizationId,
      itemId: input.itemId,
      siteId: input.siteId,
      countedQuantity: input.countedQuantity,
      unitIdentifiers: input.unitIdentifiers,
    })
    res.status(201).json({ count })
  })

  router.patch('/:id/approve', async (req, res) => {
    const auth = requireAuthContext(req)
    const countId = countIdSchema.parse(req.params.id)
    const result = await approveCount(db, {
      organizationId: auth.organizationId,
      countId,
      actorUserId: auth.userId,
    })
    res.json(result)
  })

  router.patch('/:id/reject', async (req, res) => {
    const { organizationId } = requireAuthContext(req)
    const countId = countIdSchema.parse(req.params.id)
    const count = await rejectCount(db, { organizationId, countId })
    res.json({ count })
  })

  router.get('/:id', async (req, res) => {
    const { organizationId } = requireAuthContext(req)
    const countId = countIdSchema.parse(req.params.id)
    const count = await db.count.findFirst({
      where: { id: countId, organizationId },
      include: { item: true, site: true, movement: true },
    })
    if (!count) throw new ApiError(404, 'Count not found')
    res.json({ count })
  })

  return router
}
