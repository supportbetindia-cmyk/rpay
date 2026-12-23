-- CreateTable
CREATE TABLE "app_setting" (
    "key" TEXT NOT NULL,
    "value" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_setting_pkey" PRIMARY KEY ("key")
);

-- ── Hand-written: only the two known switches can be stored (admin spec P7) ──
ALTER TABLE "app_setting" ADD CONSTRAINT "app_setting_known_key"
  CHECK ("key" IN ('buying_paused', 'selling_paused'));
