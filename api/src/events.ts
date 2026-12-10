import type { UnitState } from './generated/prisma/enums.js'

export type InventoryEventMessage = {
  type: 'inventory.updated' | 'service-ticket.updated'
  organizationId: string
  unitId: string
  state: UnitState
}
