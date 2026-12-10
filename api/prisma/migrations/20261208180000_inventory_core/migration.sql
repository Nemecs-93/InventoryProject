-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "LocationKind" AS ENUM ('WAREHOUSE', 'STORE', 'SERVICE_CENTRE');

-- CreateEnum
CREATE TYPE "UnitState" AS ENUM ('IN_STOCK', 'DEMO', 'SOLD', 'FAULTY', 'IN_SERVICE');

-- CreateEnum
CREATE TYPE "SaleCondition" AS ENUM ('NEW', 'USED');

-- CreateEnum
CREATE TYPE "ServiceTicketStatus" AS ENUM ('IN_SERVICE', 'RETURNED');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" VARCHAR(32) NOT NULL DEFAULT 'MEMBER',

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("organization_id","user_id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "kind" "LocationKind" NOT NULL DEFAULT 'STORE',

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "tracks_identity" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "serial_number" VARCHAR(128),
    "imei" VARCHAR(16),
    "state" "UnitState" NOT NULL DEFAULT 'IN_STOCK',
    "sale_condition" "SaleCondition",
    "was_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "from_state" "UnitState",
    "to_state" "UnitState" NOT NULL,
    "from_location_id" UUID,
    "to_location_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_tickets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "service_centre_location_id" UUID NOT NULL,
    "return_location_id" UUID,
    "description" VARCHAR(2000) NOT NULL,
    "status" "ServiceTicketStatus" NOT NULL DEFAULT 'IN_SERVICE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returned_at" TIMESTAMPTZ(6),

    CONSTRAINT "service_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "locations_id_organization_id_key" ON "locations"("id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "locations_organization_id_name_key" ON "locations"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "items_id_organization_id_key" ON "items"("id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "items_organization_id_sku_key" ON "items"("organization_id", "sku");

-- CreateIndex
CREATE INDEX "units_organization_id_state_location_id_idx" ON "units"("organization_id", "state", "location_id");

-- CreateIndex
CREATE UNIQUE INDEX "units_id_organization_id_key" ON "units"("id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "units_organization_id_serial_number_key" ON "units"("organization_id", "serial_number");

-- CreateIndex
CREATE UNIQUE INDEX "units_organization_id_imei_key" ON "units"("organization_id", "imei");

-- CreateIndex
CREATE INDEX "inventory_events_organization_id_occurred_at_idx" ON "inventory_events"("organization_id", "occurred_at");

-- CreateIndex
CREATE INDEX "service_tickets_organization_id_status_idx" ON "service_tickets"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "service_tickets_id_organization_id_key" ON "service_tickets"("id", "organization_id");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "units" ADD CONSTRAINT "units_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "units" ADD CONSTRAINT "units_item_id_organization_id_fkey" FOREIGN KEY ("item_id", "organization_id") REFERENCES "items"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "units" ADD CONSTRAINT "units_location_id_organization_id_fkey" FOREIGN KEY ("location_id", "organization_id") REFERENCES "locations"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_unit_id_organization_id_fkey" FOREIGN KEY ("unit_id", "organization_id") REFERENCES "units"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_organization_id_actor_user_id_fkey" FOREIGN KEY ("organization_id", "actor_user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A ledger event may only reference locations owned by the unit's tenant.
ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_from_location_id_organization_id_fkey" FOREIGN KEY ("from_location_id", "organization_id") REFERENCES "locations"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_to_location_id_organization_id_fkey" FOREIGN KEY ("to_location_id", "organization_id") REFERENCES "locations"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_tickets" ADD CONSTRAINT "service_tickets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_tickets" ADD CONSTRAINT "service_tickets_unit_id_organization_id_fkey" FOREIGN KEY ("unit_id", "organization_id") REFERENCES "units"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_tickets" ADD CONSTRAINT "service_tickets_service_centre_location_id_organization_id_fkey" FOREIGN KEY ("service_centre_location_id", "organization_id") REFERENCES "locations"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_tickets" ADD CONSTRAINT "service_tickets_return_location_id_organization_id_fkey" FOREIGN KEY ("return_location_id", "organization_id") REFERENCES "locations"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep unit identification and sale/demo rules enforceable outside the API.
ALTER TABLE "units"
    ADD CONSTRAINT "units_identifier_required"
        CHECK ("serial_number" IS NOT NULL OR "imei" IS NOT NULL),
    ADD CONSTRAINT "units_imei_format"
        CHECK ("imei" IS NULL OR "imei" ~ '^[0-9]{15}$'),
    ADD CONSTRAINT "units_serial_number_not_blank"
        CHECK ("serial_number" IS NULL OR length(btrim("serial_number")) > 0),
    ADD CONSTRAINT "units_serial_number_canonical"
        CHECK ("serial_number" IS NULL OR "serial_number" = upper(btrim("serial_number"))),
    ADD CONSTRAINT "units_demo_state_recorded"
        CHECK ("state" <> 'DEMO' OR "was_demo"),
    ADD CONSTRAINT "units_sale_condition_required"
        CHECK ("state" <> 'SOLD' OR "sale_condition" IS NOT NULL),
    ADD CONSTRAINT "units_demo_cannot_be_sold_as_new"
        CHECK (NOT ("was_demo" AND "state" = 'SOLD' AND "sale_condition" = 'NEW'));

ALTER TABLE "service_tickets"
    ADD CONSTRAINT "service_tickets_return_state_consistent"
        CHECK (
            ("status" = 'IN_SERVICE' AND "returned_at" IS NULL AND "return_location_id" IS NULL)
            OR ("status" = 'RETURNED' AND "returned_at" IS NOT NULL AND "return_location_id" IS NOT NULL)
        );

