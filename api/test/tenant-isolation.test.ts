import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

const jwtSecret = 'test-secret-with-at-least-thirty-two-characters'
const app = createApp({ db: prisma, jwtSecret })

describe('tenant isolation and unit lifecycle', () => {
  const suffix = randomUUID()
  const organizationIds: string[] = []
  let tokenA!: string
  let tokenB!: string
  let organizationAId!: string
  let unitAId!: string
  let unitBId!: string
  let locationAId!: string
  let serviceCentreAId!: string
  let serviceCentreBId!: string
  let ticketBId!: string
  let userAId!: string
  let itemAId!: string

  beforeAll(async () => {
    const [organizationA, organizationB] = await Promise.all([
      prisma.organization.create({ data: { name: `Tenant A ${suffix}` } }),
      prisma.organization.create({ data: { name: `Tenant B ${suffix}` } }),
    ])
    organizationAId = organizationA.id
    organizationIds.push(organizationA.id, organizationB.id)

    const [userA, userB] = await Promise.all([
      prisma.user.create({
        data: {
          email: `tenant-a-${suffix}@example.test`,
          passwordHash: 'test-only',
          memberships: { create: { organizationId: organizationA.id, role: 'ADMIN' } },
        },
      }),
      prisma.user.create({
        data: {
          email: `tenant-b-${suffix}@example.test`,
          passwordHash: 'test-only',
          memberships: { create: { organizationId: organizationB.id, role: 'ADMIN' } },
        },
      }),
    ])
    userAId = userA.id
    tokenA = jwt.sign({ organizationId: organizationA.id }, jwtSecret, { subject: userA.id })
    tokenB = jwt.sign({ organizationId: organizationB.id }, jwtSecret, { subject: userB.id })

    const [locationA, locationB, serviceCentreA, serviceCentreB] = await Promise.all([
      prisma.location.create({
        data: { organizationId: organizationA.id, name: `Warehouse A ${suffix}`, kind: 'WAREHOUSE' },
      }),
      prisma.location.create({
        data: { organizationId: organizationB.id, name: `Warehouse B ${suffix}`, kind: 'WAREHOUSE' },
      }),
      prisma.location.create({
        data: { organizationId: organizationA.id, name: `Service A ${suffix}`, kind: 'SERVICE_CENTRE' },
      }),
      prisma.location.create({
        data: { organizationId: organizationB.id, name: `Service B ${suffix}`, kind: 'SERVICE_CENTRE' },
      }),
    ])
    locationAId = locationA.id
    serviceCentreAId = serviceCentreA.id
    serviceCentreBId = serviceCentreB.id

    const [itemA, itemB] = await Promise.all([
      prisma.item.create({
        data: { organizationId: organizationA.id, sku: `SKU-A-${suffix}`, name: 'Phone' },
      }),
      prisma.item.create({
        data: { organizationId: organizationB.id, sku: `SKU-B-${suffix}`, name: 'Phone' },
      }),
    ])
    itemAId = itemA.id
    const [unitA, unitB] = await Promise.all([
      prisma.unit.create({
        data: {
          organizationId: organizationA.id,
          itemId: itemA.id,
          locationId: locationA.id,
          serialNumber: `SERIAL-A-${suffix}`.toUpperCase(),
        },
      }),
      prisma.unit.create({
        data: {
          organizationId: organizationB.id,
          itemId: itemB.id,
          locationId: locationB.id,
          serialNumber: `SERIAL-B-${suffix}`.toUpperCase(),
        },
      }),
    ])
    unitAId = unitA.id
    unitBId = unitB.id

    await prisma.unit.update({
      where: { id: unitB.id },
      data: { state: 'IN_SERVICE', locationId: serviceCentreB.id },
    })
    const ticketB = await prisma.serviceTicket.create({
      data: {
        organizationId: organizationB.id,
        unitId: unitB.id,
        serviceCentreLocationId: serviceCentreB.id,
        description: 'Fixture ticket for isolation test',
      },
    })
    ticketBId = ticketB.id
  })

  afterAll(async () => {
    await prisma.$transaction([
      prisma.inventoryEvent.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.serviceTicket.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.unit.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.item.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.location.deleteMany({ where: { organizationId: { in: organizationIds } } }),
      prisma.organization.deleteMany({ where: { id: { in: organizationIds } } }),
    ])
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [`tenant-a-${suffix}@example.test`, `tenant-b-${suffix}@example.test`],
        },
      },
    })
    await prisma.$disconnect()
  })

  it('scopes inventory and service tickets to the authenticated organization', async () => {
    const ownUnit = await request(app)
      .get(`/api/v1/units/${unitAId}`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(ownUnit.status).toBe(200)

    const duplicateIdentifier = await request(app)
      .post('/api/v1/units')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        itemId: itemAId,
        locationId: locationAId,
        serialNumber: `serial-a-${suffix}`,
      })
    expect(duplicateIdentifier.status).toBe(409)

    const crossTenantRead = await request(app)
      .get(`/api/v1/units/${unitBId}`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(crossTenantRead.status).toBe(404)

    const crossTenantWrite = await request(app)
      .patch(`/api/v1/units/${unitBId}/state`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ state: 'SOLD', locationId: locationAId, saleCondition: 'NEW' })
    expect(crossTenantWrite.status).toBe(404)

    const crossTenantTicketRead = await request(app)
      .get(`/api/v1/service-tickets/${ticketBId}`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(crossTenantTicketRead.status).toBe(404)

    const crossTenantTicketWrite = await request(app)
      .patch(`/api/v1/service-tickets/${ticketBId}/return`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ returnLocationId: locationAId })
    expect(crossTenantTicketWrite.status).toBe(404)

    const unchanged = await prisma.unit.findUniqueOrThrow({ where: { id: unitBId } })
    expect(unchanged.state).toBe('IN_SERVICE')
    expect(unchanged.organizationId).not.toBe(organizationAId)

    const noMembership = await request(app)
      .get('/api/v1/units')
      .set('Authorization', `Bearer ${jwt.sign({ organizationId: organizationAId }, jwtSecret, { subject: randomUUID() })}`)
    expect(noMembership.status).toBe(403)

    const demo = await request(app)
      .patch(`/api/v1/units/${unitAId}/state`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ state: 'DEMO', locationId: locationAId })
    expect(demo.status).toBe(200)

    const soldAsNew = await request(app)
      .patch(`/api/v1/units/${unitAId}/state`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ state: 'SOLD', locationId: locationAId, saleCondition: 'NEW' })
    expect(soldAsNew.status).toBe(409)

    const faulty = await request(app)
      .patch(`/api/v1/units/${unitAId}/state`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ state: 'FAULTY', locationId: locationAId })
    expect(faulty.status).toBe(200)

    const ticket = await request(app)
      .post('/api/v1/service-tickets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        unitId: unitAId,
        serviceCentreLocationId: serviceCentreAId,
        description: 'Screen fault',
      })
    expect(ticket.status).toBe(201)

    const inService = await prisma.unit.findUniqueOrThrow({ where: { id: unitAId } })
    expect(inService.state).toBe('IN_SERVICE')
    expect(inService.locationId).toBe(serviceCentreAId)

    const returned = await request(app)
      .patch(`/api/v1/service-tickets/${ticket.body.ticket.id}/return`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ returnLocationId: locationAId })
    expect(returned.status).toBe(200)
    expect(returned.body.ticket.status).toBe('RETURNED')

    const backInStock = await prisma.unit.findUniqueOrThrow({ where: { id: unitAId } })
    expect(backInStock.state).toBe('IN_STOCK')
    expect(backInStock.locationId).toBe(locationAId)

    expect(serviceCentreBId).not.toBe(serviceCentreAId)
    expect(userAId).toBeTruthy()
  })
})
