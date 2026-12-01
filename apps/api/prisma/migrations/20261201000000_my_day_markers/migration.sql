-- My Day: per-member "since my last visit" marker (tenant table, FORCE RLS).
CREATE TABLE "my_day_markers" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "lastVisitedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "my_day_markers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "my_day_markers_membershipId_key" ON "my_day_markers"("membershipId");
CREATE INDEX "my_day_markers_organizationId_idx" ON "my_day_markers"("organizationId");

ALTER TABLE "my_day_markers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "my_day_markers" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "my_day_markers" USING ("organizationId" = wm_current_org()) WITH CHECK ("organizationId" = wm_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON "my_day_markers" TO workmesh_app;
