ALTER TABLE "Whiteboard" ALTER COLUMN "teacherId" DROP NOT NULL;
ALTER TABLE "Whiteboard" ADD COLUMN "publicKey" TEXT;

CREATE UNIQUE INDEX "Whiteboard_publicKey_key" ON "Whiteboard"("publicKey");
