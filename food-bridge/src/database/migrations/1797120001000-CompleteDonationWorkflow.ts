import type { MigrationInterface, QueryRunner } from 'typeorm';

export const donationWorkflowSchemaChanges = [
  `
            ALTER TABLE "reservations"
            ADD "picked_up_at" TIMESTAMP WITH TIME ZONE
        `,
  `
            ALTER TABLE "delivery_records"
            ADD "reviewed_by" uuid
        `,
  `
            ALTER TABLE "delivery_records"
            ADD "reviewed_at" TIMESTAMP WITH TIME ZONE
        `,
  `
            ALTER TABLE "delivery_records"
            ADD "review_reason" text
        `,
  `
            ALTER TYPE "public"."delivery_records_status_enum"
            ADD VALUE 'REJECTED'
        `,
  `
            CREATE INDEX "idx_donations_open_pickup_deadline" ON "donations" ("pickup_deadline", "id")
            WHERE deleted_at IS NULL
                AND status IN ('AVAILABLE', 'RESERVED')
        `,
  `
            ALTER TABLE "delivery_records"
            ADD CONSTRAINT "FK_67d84420d5098d2f8f4d4b3a424" FOREIGN KEY ("reviewed_by") REFERENCES "users"("userId") ON DELETE RESTRICT ON UPDATE NO ACTION
        `,
] as const;

export class CompleteDonationWorkflow1797120001000 implements MigrationInterface {
  name = 'CompleteDonationWorkflow1797120001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of donationWorkflowSchemaChanges) {
      await queryRunner.query(sql);
    }
    await queryRunner.query(`
          UPDATE "donations" AS donation SET "status" = 'PICKED_UP'
          FROM "reservations" AS reservation
          WHERE reservation."donation_id" = donation."id"
            AND reservation."status" = 'PICKED_UP'
            AND donation."status" = 'RESERVED'
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const reviews = (await queryRunner.query(
      'SELECT 1 FROM "delivery_records" WHERE "reviewed_at" IS NOT NULL LIMIT 1',
    )) as unknown[];
    if (reviews.length) {
      throw new Error(
        'The delivery workflow migration contains review history and cannot be reverted.',
      );
    }
    await queryRunner.query(`
            ALTER TABLE "delivery_records" DROP CONSTRAINT "FK_67d84420d5098d2f8f4d4b3a424"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."idx_donations_open_pickup_deadline"
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."delivery_records_status_enum_old" AS ENUM('REPORTED', 'CONFIRMED', 'DISPUTED')
        `);
    await queryRunner.query(
      'ALTER TABLE "delivery_records" ALTER COLUMN "status" DROP DEFAULT',
    );
    await queryRunner.query(`
            ALTER TABLE "delivery_records"
            ALTER COLUMN "status" TYPE "public"."delivery_records_status_enum_old" USING "status"::"text"::"public"."delivery_records_status_enum_old"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."delivery_records_status_enum"
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."delivery_records_status_enum_old"
            RENAME TO "delivery_records_status_enum"
        `);
    await queryRunner.query(
      `ALTER TABLE "delivery_records" ALTER COLUMN "status" SET DEFAULT 'REPORTED'`,
    );
    await queryRunner.query(`
            ALTER TABLE "delivery_records" DROP COLUMN "review_reason"
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records" DROP COLUMN "reviewed_at"
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records" DROP COLUMN "reviewed_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP COLUMN "picked_up_at"
        `);
  }
}
