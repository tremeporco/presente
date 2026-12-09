CREATE TYPE "NotificationRecipient" AS ENUM ('ADMIN', 'PARTNER');

ALTER TABLE "Notification"
ADD COLUMN "recipient" "NotificationRecipient" NOT NULL DEFAULT 'ADMIN';

CREATE INDEX "Notification_recipient_createdAt_idx"
ON "Notification"("recipient", "createdAt");

CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "recipient" "NotificationRecipient" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PushSubscription_endpoint_key"
ON "PushSubscription"("endpoint");

CREATE INDEX "PushSubscription_recipient_idx"
ON "PushSubscription"("recipient");
