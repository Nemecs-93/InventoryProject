import { Router } from 'express'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { ApiError } from '../../http/errors.js'
import { requireAuthContext } from './auth-context.js'

export function createAuthRouter(db: PrismaClient) {
  const router = Router()

  router.get('/me', async (req, res) => {
    const auth = requireAuthContext(req)
    const membership = await db.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: auth.organizationId,
          userId: auth.userId,
        },
      },
      include: { organization: true, user: { select: { id: true, email: true } } },
    })

    if (!membership) throw new ApiError(403, 'Organization membership required')

    res.json({
      user: membership.user,
      organization: membership.organization,
      role: membership.role,
    })
  })

  return router
}
