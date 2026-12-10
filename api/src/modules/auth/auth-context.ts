import type { Request } from 'express'
import { ApiError } from '../../http/errors.js'

export function requireAuthContext(req: Request) {
  if (!req.auth) throw new ApiError(401, 'Authentication required')
  return req.auth
}
