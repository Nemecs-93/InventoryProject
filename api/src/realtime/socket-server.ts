import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import type { PrismaClient } from '../generated/prisma/client.js'
import { verifyAccessToken, type AuthClaims } from '../modules/auth/token.js'

export function createSocketServer(
  httpServer: HttpServer,
  db: PrismaClient,
  jwtSecret: string,
  webOrigin: string,
) {
  const io = new Server(httpServer, {
    cors: { origin: webOrigin, methods: ['GET', 'POST'] },
  })

  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token
    if (typeof token !== 'string') {
      next(new Error('Authentication required'))
      return
    }

    let claims: AuthClaims
    try {
      claims = verifyAccessToken(token, jwtSecret)
    } catch {
      next(new Error('Invalid access token'))
      return
    }

    const membership = await db.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: claims.organizationId,
          userId: claims.sub,
        },
      },
      select: { userId: true },
    })
    if (!membership) {
      next(new Error('Organization membership required'))
      return
    }

    socket.data.organizationId = claims.organizationId
    await socket.join(`organization:${claims.organizationId}`)
    next()
  })

  return io
}
