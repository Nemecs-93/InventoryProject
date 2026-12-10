CREATE TYPE "CountStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "InventoryMovementType" AS ENUM ('ADJUSTMENT');

CREATE TABLE "counts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "counted_quantity" INTEGER NOT NULL,
    "system_quantity" INTEGER NOT NULL,
    "status" "CountStatus" NOT NULL DEFAULT 'PENDING',
    "unit_identifiers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "counts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "counts_counted_quantity_non_negative" CHECK ("counted_quantity" >= 0),
    CONSTRAINT "counts_system_quantity_non_negative" CHECK ("system_quantity" >= 0),
    CONSTRAINT "counts_approval_metadata_consistent" CHECK (
        ("approved_by_id" IS NULL AND "approved_at" IS NULL)
        OR ("status" = 'APPROVED' AND "approved_by_id" IS NOT NULL AND "approved_at" IS NOT NULL)
    )
);

CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "count_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "type" "InventoryMovementType" NOT NULL DEFAULT 'ADJUSTMENT',
    "quantity_delta" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "inventory_movements_quantity_delta_nonzero" CHECK ("quantity_delta" <> 0)
);

CREATE UNIQUE INDEX "counts_id_organization_id_key" ON "counts"("id", "organization_id");
CREATE INDEX "counts_organization_id_status_created_at_idx" ON "counts"("organization_id", "status", "created_at");
CREATE UNIQUE INDEX "inventory_movements_count_id_key" ON "inventory_movements"("count_id");
CREATE UNIQUE INDEX "inventory_movements_count_id_organization_id_key"
    ON "inventory_movements"("count_id", "organization_id");
CREATE INDEX "inventory_movements_organization_id_item_id_site_id_created_at_idx"
    ON "inventory_movements"("organization_id", "item_id", "site_id", "created_at");

ALTER TABLE "counts"
    ADD CONSTRAINT "counts_organization_id_fkey"
        FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "counts_item_id_organization_id_fkey"
        FOREIGN KEY ("item_id", "organization_id") REFERENCES "items"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "counts_site_id_organization_id_fkey"
        FOREIGN KEY ("site_id", "organization_id") REFERENCES "locations"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "counts_organization_id_approved_by_id_fkey"
        FOREIGN KEY ("organization_id", "approved_by_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_movements"
    ADD CONSTRAINT "inventory_movements_organization_id_fkey"
        FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "inventory_movements_count_id_organization_id_fkey"
        FOREIGN KEY ("count_id", "organization_id") REFERENCES "counts"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "inventory_movements_item_id_organization_id_fkey"
        FOREIGN KEY ("item_id", "organization_id") REFERENCES "items"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "inventory_movements_site_id_organization_id_fkey"
        FOREIGN KEY ("site_id", "organization_id") REFERENCES "locations"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "inventory_movements_organization_id_actor_user_id_fkey"
        FOREIGN KEY ("organization_id", "actor_user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
