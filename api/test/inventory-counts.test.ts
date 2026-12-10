import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

const jwtSecret = 'test-secret-with-at-least-thirty-two-characters'
const app = createApp({ db: prisma, jwtSecret })

describe('inventory count workflow', () => {
  const suffix = randomUUID()
  const organizationIds: string[] = []
  let token!: string
  let otherToken!: string
  let organizationId!: string
  let itemId!: string
  let siteId!: string
  let userId!: string
  let unitIds: string[] = []

  beforeAll(async () => {
    const [organization, otherOrganization] = await Promise.all([
      prisma.organization.create({ data: { name: `Count tenant ${suffix}` } }),
      prisma.organization.create({ data: { name: `Other count tenant ${suffix}` } }),
    ])
    organizationId = organization.id
    organizationIds.push(organization.id, otherOrganization.id)

    const [user, otherUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: `count-${suffix}@example.test`,
          passwordHash: 'test-only',
          memberships: { create: { organizationId: organization.id, role: 'ADMIN' } },
        },
      }),
      prisma.user.create({
        data: {
          email: `other-count-${suffix}@example.test`,
          passwordHash: 'test-only',
          memberships: { create: { organizationId: otherOrganization.id, role: 'ADMIN' } },
        },
      }),
    ])
    userId = user.id
    token = jwt.sign({ organizationId: organization.id }, jwtSecret, { subject: user.id })
    otherToken = jwt.sign(
      { organizationId: otherOrganization.id },
      jwtSecret,
      { subject: otherUser.id },
    )

    const [site, item] = await Promise.all([
      prisma.location.create({
        data: { organizationId: organization.id, name: `Count site ${suffix}`, kind: 'WAREHOUSE' },
      }),
      prisma.item.create({
        data: {
          organizationId: organization.id,
          sku: `COUNT-${suffix}`,
          name: 'Bulk test item',
          tracksIdentity: false,
        },
      }),
    ])
    siteId = site.id
    itemId = item.id

    const units = await Promise.all([1, 2].map((number) => prisma.unit.create({
      data: {
        organizationId: organization.id,
        itemId: item.id,
        locationId: site.id,
        serialNumber: `COUNT-${suffix}-${number}`,
      },
    })))
    unitIds = units.map((unit) => unit.id)
  })

  afterAll(async () => {
    await prisma.$transaction([
      prisma.inventoryMovement.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.count.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.inventoryEvent.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.serviceTicket.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.unit.deleteMany({ where: { id: { in: unitIds } } }),
      prisma.item.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.location.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.organization.deleteMany({ where: { id: { in: organizationIds } } }),
    ])
    await prisma.user.deleteMany({
      where: {
        email: { in: [`count-${suffix}@example.test`, `other-count-${suffix}@example.test`] },
      },
    })
    await prisma.$disconnect()
  })

  it('approves exact matches immediately without creating a ledger movement', async () => {
    const response = await request(app)
      .post('/api/counts')
      .set('Authorization', `Bearer ${token}`)
      .send({ siteId, itemId, countedQuantity: 2 })

    expect(response.status).toBe(201)
    expect(response.body.count).toMatchObject({
      organizationId,
      itemId,
      siteId,
      countedQuantity: 2,
      systemQuantity: 2,
      status: 'APPROVED',
      approvedById: null,
      approvedAt: null,
      movement: null,
    })
    await expect(prisma.inventoryMovement.count({
      where: { organizationId, countId: response.body.count.id },
    })).resolves.toBe(0)
  })

  it('keeps discrepancies pending until explicitly approved or rejected', async () => {
    const response = await request(app)
      .post('/api/counts')
      .set('Authorization', `Bearer ${token}`)
      .send({ siteId, itemId, countedQuantity: 5 })

    expect(response.status).toBe(201)
    expect(response.body.count).toMatchObject({
      systemQuantity: 2,
      countedQuantity: 5,
      status: 'PENDING',
      movement: null,
    })
    await expect(prisma.inventoryMovement.count({
      where: { organizationId, countId: response.body.count.id },
    })).resolves.toBe(0)
    await expect(prisma.unit.count({
      where: { organizationId, itemId, locationId: siteId, state: { not: 'SOLD' } },
    })).resolves.toBe(2)

    const rejected = await request(app)
      .patch(`/api/counts/${response.body.count.id}/reject`)
      .set('Authorization', `Bearer ${token}`)
    expect(rejected.status).toBe(200)
    expect(rejected.body.count.status).toBe('REJECTED')
    await expect(prisma.inventoryMovement.count({
      where: { organizationId, countId: response.body.count.id },
    })).resolves.toBe(0)
  })

  it('approves a discrepancy once when duplicate approvals race', async () => {
    const submitted = await request(app)
      .post('/api/counts')
      .set('Authorization', `Bearer ${token}`)
      .send({ siteId, itemId, countedQuantity: 6 })

    expect(submitted.status).toBe(201)
    const countId = submitted.body.count.id as string
    const [approved, concurrentApproval] = await Promise.all([
      request(app)
        .patch(`/api/counts/${countId}/approve`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .patch(`/api/counts/${countId}/approve`)
        .set('Authorization', `Bearer ${token}`),
    ])
    expect([approved.status, concurrentApproval.status].sort()).toEqual([200, 400])
    const successfulApproval = approved.status === 200 ? approved : concurrentApproval
    expect(successfulApproval.body.count).toMatchObject({
      status: 'APPROVED',
      approvedById: userId,
      movement: {
        countId,
        organizationId,
        itemId,
        siteId,
        actorUserId: userId,
        type: 'ADJUSTMENT',
        quantityDelta: 4,
      },
    })
    await expect(prisma.inventoryMovement.count({
      where: { organizationId, countId },
    })).resolves.toBe(1)

    const reconciled = await request(app)
      .post('/api/counts')
      .set('Authorization', `Bearer ${token}`)
      .send({ siteId, itemId, countedQuantity: 6 })
    expect(reconciled.body.count).toMatchObject({
      systemQuantity: 6,
      status: 'APPROVED',
      movement: null,
    })
  })

  it('rejects invalid quantities and hides counts from other organizations', async () => {
    const submitted = await request(app)
      .post('/api/counts')
      .set('Authorization', `Bearer ${token}`)
      .send({ siteId, itemId, countedQuantity: -1 })
    expect(submitted.status).toBe(400)

    const ownCount = await prisma.count.findFirstOrThrow({ where: { organizationId } })
    const hidden = await request(app)
      .get(`/api/counts/${ownCount.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
    expect(hidden.status).toBe(404)
  })
})
