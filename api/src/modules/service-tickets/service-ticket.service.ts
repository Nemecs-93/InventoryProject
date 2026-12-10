import { Prisma, type PrismaClient } from '../../generated/prisma/client.js'
import { ApiError } from '../../http/errors.js'

export async function dispatchFaultyUnit(
  db: PrismaClient,
  input: {
    organizationId: string
    actorUserId: string
    unitId: string
    serviceCentreLocationId: string
    description: string
  },
) {
  return db.$transaction(async (tx) => {
    const unit = await tx.unit.findFirst({
      where: { id: input.unitId, organizationId: input.organizationId },
    })
    if (!unit) throw new ApiError(404, 'Unit not found')
    if (unit.state !== 'FAULTY') throw new ApiError(409, 'Only faulty units can be sent for service')

    const serviceCentre = await tx.location.findFirst({
      where: {
        id: input.serviceCentreLocationId,
        organizationId: input.organizationId,
        kind: 'SERVICE_CENTRE',
      },
    })
    if (!serviceCentre) throw new ApiError(404, 'Service centre not found')

    const changed = await tx.unit.updateMany({
      where: {
        id: unit.id,
        organizationId: input.organizationId,
        state: 'FAULTY',
        locationId: unit.locationId,
      },
      data: { state: 'IN_SERVICE', locationId: serviceCentre.id },
    })
    if (changed.count !== 1) throw new ApiError(409, 'Unit changed concurrently; reload and retry')

    const ticket = await tx.serviceTicket.create({
      data: {
        organizationId: input.organizationId,
        unitId: unit.id,
        serviceCentreLocationId: serviceCentre.id,
        description: input.description,
      },
    })

    await tx.inventoryEvent.create({
      data: {
        organizationId: input.organizationId,
        unitId: unit.id,
        actorUserId: input.actorUserId,
        fromState: 'FAULTY',
        toState: 'IN_SERVICE',
        fromLocationId: unit.locationId,
        toLocationId: serviceCentre.id,
      },
    })
    return ticket
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  })
}

export async function returnServicedUnit(
  db: PrismaClient,
  input: {
    organizationId: string
    actorUserId: string
    ticketId: string
    returnLocationId: string
  },
) {
  return db.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findFirst({
      where: { id: input.ticketId, organizationId: input.organizationId },
    })
    if (!ticket) throw new ApiError(404, 'Service ticket not found')
    if (ticket.status !== 'IN_SERVICE') throw new ApiError(409, 'Service ticket is already closed')

    const returnLocation = await tx.location.findFirst({
      where: {
        id: input.returnLocationId,
        organizationId: input.organizationId,
        kind: { not: 'SERVICE_CENTRE' },
      },
    })
    if (!returnLocation) throw new ApiError(404, 'Return location not found')

    const changedUnit = await tx.unit.updateMany({
      where: {
        id: ticket.unitId,
        organizationId: input.organizationId,
        state: 'IN_SERVICE',
        locationId: ticket.serviceCentreLocationId,
      },
      data: { state: 'IN_STOCK', locationId: returnLocation.id },
    })
    if (changedUnit.count !== 1) throw new ApiError(409, 'Unit is not at this ticket service centre')

    const changedTicket = await tx.serviceTicket.updateMany({
      where: { id: ticket.id, organizationId: input.organizationId, status: 'IN_SERVICE' },
      data: {
        status: 'RETURNED',
        returnLocationId: returnLocation.id,
        returnedAt: new Date(),
      },
    })
    if (changedTicket.count !== 1) throw new ApiError(409, 'Service ticket changed concurrently')

    await tx.inventoryEvent.create({
      data: {
        organizationId: input.organizationId,
        unitId: ticket.unitId,
        actorUserId: input.actorUserId,
        fromState: 'IN_SERVICE',
        toState: 'IN_STOCK',
        fromLocationId: ticket.serviceCentreLocationId,
        toLocationId: returnLocation.id,
      },
    })
    return tx.serviceTicket.findFirstOrThrow({
      where: { id: ticket.id, organizationId: input.organizationId },
    })
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  })
}
