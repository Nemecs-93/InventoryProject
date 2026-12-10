import { Router } from 'express'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { requireAuthContext } from '../auth/auth-context.js'

export function createOrganizationRouter(db: PrismaClient) {
  const router = Router()

  router.get('/current', async (req, res) => {
    const { organizationId } = requireAuthContext(req)
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
    })
    res.json({ organization })
  })

  return router
}
