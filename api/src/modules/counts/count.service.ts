import { Prisma, type PrismaClient } from '../../generated/prisma/client.js'
import { ApiError } from '../../http/errors.js'

async function getSystemQuantity(
  tx: Prisma.TransactionClient,
  input: { organizationId: string; itemId: string; siteId: string },
) {
  const [unitCount, movementTotals] = await Promise.all([
    tx.unit.count({
      where: {
        organizationId: input.organizationId,
        itemId: input.itemId,
        locationId: input.siteId,
        state: { not: 'SOLD' },
      },
    }),
    tx.inventoryMovement.aggregate({
      where: {
        organizationId: input.organizationId,
        itemId: input.itemId,
        siteId: input.siteId,
      },
      _sum: { quantityDelta: true },
    }),
  ])
  return unitCount + (movementTotals._sum.quantityDelta ?? 0)
}

export async function submitCount(
  db: PrismaClient,
  input: {
    organizationId: string
    itemId: string
    siteId: string
    countedQuantity: number
    unitIdentifiers?: string[]
  },
) {
  return db.$transaction(async (tx) => {
    const [item, site] = await Promise.all([
      tx.item.findFirst({
        where: { id: input.itemId, organizationId: input.organizationId },
        select: { id: true, tracksIdentity: true },
      }),
      tx.location.findFirst({
        where: { id: input.siteId, organizationId: input.organizationId },
        select: { id: true },
      }),
    ])
    if (!item) throw new ApiError(404, 'Item not found')
    if (!site) throw new ApiError(404, 'Site not found')
    if (!item.tracksIdentity && input.unitIdentifiers?.length) {
      throw new ApiError(400, 'Unit identifiers can only be supplied for identity-tracked items')
    }

    const systemQuantity = await getSystemQuantity(tx, {
      organizationId: input.organizationId,
      itemId: item.id,
      siteId: site.id,
    })
    if (systemQuantity < 0) {
      throw new ApiError(409, 'Inventory balance is negative; resolve the ledger discrepancy before counting')
    }

    const status = input.countedQuantity === systemQuantity ? 'APPROVED' : 'PENDING'
    return tx.count.create({
      data: {
        organizationId: input.organizationId,
        itemId: item.id,
        siteId: site.id,
        countedQuantity: input.countedQuantity,
        systemQuantity,
        status,
        unitIdentifiers: input.unitIdentifiers,
      },
      include: { movement: true },
    })
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
  })
}

export async function approveCount(
  db: PrismaClient,
  input: {
    organizationId: string
    countId: string
    actorUserId: string
  },
) {
  return db.$transaction(async (tx) => {
    const count = await tx.count.findFirst({
      where: { id: input.countId, organizationId: input.organizationId },
    })
    if (!count) throw new ApiError(404, 'Count not found')
    if (count.status !== 'PENDING') throw new ApiError(400, 'Only pending counts can be approved')

    const approvedAt = new Date()
    const updated = await tx.count.updateMany({
      where: {
        id: count.id,
        organizationId: input.organizationId,
        status: 'PENDING',
      },
      data: {
        status: 'APPROVED',
        approvedById: input.actorUserId,
        approvedAt,
      },
    })
    if (updated.count !== 1) throw new ApiError(400, 'Only pending counts can be approved')

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId: count.organizationId,
        countId: count.id,
        itemId: count.itemId,
        siteId: count.siteId,
        actorUserId: input.actorUserId,
        type: 'ADJUSTMENT',
        quantityDelta: count.countedQuantity - count.systemQuantity,
      },
    })
    const approvedCount = await tx.count.findFirstOrThrow({
      where: { id: count.id, organizationId: input.organizationId },
      include: { movement: true },
    })
    return { count: approvedCount, movement }
  })
}

export async function rejectCount(
  db: PrismaClient,
  input: { organizationId: string; countId: string },
) {
  const count = await db.count.findFirst({
    where: { id: input.countId, organizationId: input.organizationId },
    select: { id: true, status: true },
  })
  if (!count) throw new ApiError(404, 'Count not found')
  if (count.status !== 'PENDING') throw new ApiError(400, 'Only pending counts can be rejected')

  const updated = await db.count.updateMany({
    where: {
      id: count.id,
      organizationId: input.organizationId,
      status: 'PENDING',
    },
    data: { status: 'REJECTED' },
  })
  if (updated.count !== 1) throw new ApiError(400, 'Only pending counts can be rejected')

  return db.count.findFirstOrThrow({
    where: { id: count.id, organizationId: input.organizationId },
    include: { movement: true },
  })
}
