import type { NextFunction, Request, Response } from 'express'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { ApiError } from '../../http/errors.js'
import { verifyAccessToken, type AuthClaims } from './token.js'

export function requireAuthentication(db: PrismaClient, jwtSecret: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const [scheme, token] = (req.header('authorization') ?? '').split(' ')
    if (scheme !== 'Bearer' || !token) {
      next(new ApiError(401, 'Bearer token required'))
      return
    }

    let claims: AuthClaims
    try {
      claims = verifyAccessToken(token, jwtSecret)
    } catch {
      next(new ApiError(401, 'Invalid access token'))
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
      next(new ApiError(403, 'Organization membership required'))
      return
    }

    req.auth = { userId: claims.sub, organizationId: claims.organizationId }
    next()
  }
}
