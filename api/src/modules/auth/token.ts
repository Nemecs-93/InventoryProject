import jwt, { type JwtPayload } from 'jsonwebtoken'
import { z } from 'zod'

const claimsSchema = z.object({
  sub: z.string().uuid(),
  organizationId: z.string().uuid(),
})

export type AuthClaims = z.infer<typeof claimsSchema>

export function verifyAccessToken(token: string, secret: string): AuthClaims {
  const decoded = jwt.verify(token, secret)
  const payload = typeof decoded === 'string' ? undefined : (decoded as JwtPayload)
  return claimsSchema.parse(payload)
}
