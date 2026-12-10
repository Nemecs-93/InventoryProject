import { Prisma, type PrismaClient } from '../../generated/prisma/client.js'
import type { SaleCondition, UnitState } from '../../generated/prisma/enums.js'
import { ApiError } from '../../http/errors.js'

const allowedTransitions: Record<UnitState, UnitState[]> = {
  IN_STOCK: ['DEMO', 'SOLD', 'FAULTY'],
  DEMO: ['IN_STOCK', 'SOLD', 'FAULTY'],
  SOLD: [],
  FAULTY: [],
  IN_SERVICE: [],
}

export type UnitTransition = {
  state: UnitState
  locationId: string
  saleCondition?: SaleCondition
}

export async function transitionUnit(
  db: PrismaClient,
  input: {
    organizationId: string
    unitId: string
    actorUserId: string
    transition: UnitTransition
  },
) {
  return db.$transaction(async (tx) => {
    const unit = await tx.unit.findFirst({
      where: { id: input.unitId, organizationId: input.organizationId },
    })
    if (!unit) throw new ApiError(404, 'Unit not found')
    if (input.transition.state === 'IN_SERVICE') {
      throw new ApiError(409, 'Use a service ticket to dispatch faulty units')
    }
    if (!allowedTransitions[unit.state].includes(input.transition.state)) {
      throw new ApiError(409, `Cannot transition unit from ${unit.state} to ${input.transition.state}`)
    }

    const location = await tx.location.findFirst({
      where: { id: input.transition.locationId, organizationId: input.organizationId },
      select: { id: true },
    })
    if (!location) throw new ApiError(404, 'Location not found')

    const saleCondition = input.transition.state === 'SOLD'
      ? input.transition.saleCondition
      : null
    const hasBeenDemo = unit.wasDemo || input.transition.state === 'DEMO'
    if (input.transition.state === 'SOLD' && !saleCondition) {
      throw new ApiError(400, 'A sale condition is required when selling a unit')
    }
    if (hasBeenDemo && input.transition.state === 'SOLD' && saleCondition === 'NEW') {
      throw new ApiError(409, 'A demo unit cannot be sold as new')
    }

    const result = await tx.unit.updateMany({
      where: {
        id: unit.id,
        organizationId: input.organizationId,
        state: unit.state,
        locationId: unit.locationId,
      },
      data: {
        state: input.transition.state,
        locationId: location.id,
        saleCondition,
        wasDemo: hasBeenDemo,
      },
    })
    if (result.count !== 1) throw new ApiError(409, 'Unit changed concurrently; reload and retry')

    await tx.inventoryEvent.create({
      data: {
        organizationId: input.organizationId,
        unitId: unit.id,
        actorUserId: input.actorUserId,
        fromState: unit.state,
        toState: input.transition.state,
        fromLocationId: unit.locationId,
        toLocationId: location.id,
      },
    })

    return tx.unit.findFirstOrThrow({
      where: { id: unit.id, organizationId: input.organizationId },
    })
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  })
}
