-- Keep the closing date of older forms that inherited their availability.
UPDATE "Form"
SET "endDate" = (SELECT "endDate" FROM "FormGroup" WHERE "FormGroup"."id" = "Form"."formGroup")
WHERE "endDate" IS NULL;
