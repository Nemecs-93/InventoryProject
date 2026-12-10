import type { ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'
import { ApiError } from './errors.js'
import { Prisma } from '../generated/prisma/client.js'

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ZodError) {
    res.status(400).json({ error: 'Invalid request', details: error.issues })
    return
  }

  if (error instanceof ApiError) {
    res.status(error.statusCode).json({ error: error.message })
    return
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    res.status(409).json({ error: 'A record with that identifier already exists' })
    return
  }

  console.error('Unhandled API error', error)
  res.status(500).json({ error: 'Internal server error' })
}
