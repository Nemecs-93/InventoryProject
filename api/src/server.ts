import { createServer } from 'node:http'
import { createApp } from './app.js'
import { env } from './config/env.js'
import { prisma } from './lib/prisma.js'
import { createInventoryEventQueue } from './queues/inventory-events.js'
import { createSocketServer } from './realtime/socket-server.js'

const httpServer = createServer()
const events = createInventoryEventQueue(env.REDIS_URL)
const io = createSocketServer(httpServer, prisma, env.JWT_SECRET, env.WEB_ORIGIN)
const app = createApp({
  jwtSecret: env.JWT_SECRET,
  webOrigin: env.WEB_ORIGIN,
  publish: async (event) => {
    io.to(`organization:${event.organizationId}`).emit(event.type, event)
    try {
      await events.publish(event)
    } catch (error) {
      console.error('Failed to enqueue inventory event', error)
    }
  },
})
httpServer.on('request', app)

httpServer.listen(env.PORT, () => {
  console.info(`StockRoom API listening on http://localhost:${env.PORT}`)
})

async function shutdown() {
  io.close()
  await events.close()
  await prisma.$disconnect()
  httpServer.close()
}

process.once('SIGINT', () => void shutdown())
process.once('SIGTERM', () => void shutdown())
