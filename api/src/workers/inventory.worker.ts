import { Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { env } from '../config/env.js'
import type { InventoryEventMessage } from '../events.js'
import { INVENTORY_EVENTS_QUEUE } from '../queues/inventory-events.js'

const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null })
const worker = new Worker<InventoryEventMessage>(
  INVENTORY_EVENTS_QUEUE,
  async (job) => {
    console.info('Processed inventory event', {
      jobId: job.id,
      type: job.data.type,
      organizationId: job.data.organizationId,
      unitId: job.data.unitId,
    })
  },
  { connection },
)

worker.on('failed', (job, error) => {
  console.error('Inventory event job failed', { jobId: job?.id, error })
})

async function shutdown() {
  await worker.close()
  await connection.quit()
}

process.once('SIGINT', () => void shutdown())
process.once('SIGTERM', () => void shutdown())
