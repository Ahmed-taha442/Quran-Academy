CREATE TABLE "Whiteboard" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Teacher whiteboard',
    "state" JSONB NOT NULL DEFAULT '{}',
    "isOpen" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Whiteboard_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Whiteboard_teacherId_key" ON "Whiteboard"("teacherId");
CREATE INDEX "Whiteboard_isOpen_updatedAt_idx" ON "Whiteboard"("isOpen", "updatedAt");

ALTER TABLE "Whiteboard"
ADD CONSTRAINT "Whiteboard_teacherId_fkey"
FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
