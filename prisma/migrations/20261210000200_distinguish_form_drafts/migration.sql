-- Existing forms stay in history. The builder explicitly marks new drafts.
ALTER TABLE "Form" ADD COLUMN "isDraft" BOOLEAN NOT NULL DEFAULT false;
