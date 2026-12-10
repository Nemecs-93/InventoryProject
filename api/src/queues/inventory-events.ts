import { Queue } from 'bullmq'
import { Redis } from 'ioredis'
import type { InventoryEventMessage } from '../events.js'

export const INVENTORY_EVENTS_QUEUE = 'stockroom-inventory-events'

export function createInventoryEventQueue(redisUrl: string) {
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null })
  const queue = new Queue<InventoryEventMessage>(INVENTORY_EVENTS_QUEUE, { connection })

  return {
    async publish(event: InventoryEventMessage) {
      await queue.add(event.type, event)
    },
    async close() {
      await queue.close()
      await connection.quit()
    },
  }
}
