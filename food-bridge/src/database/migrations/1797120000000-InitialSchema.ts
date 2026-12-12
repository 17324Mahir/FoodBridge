import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1797120000000 implements MigrationInterface {
  name = 'InitialSchema1797120000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "food_categories" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(100) NOT NULL,
                "is_active" boolean NOT NULL DEFAULT true,
                CONSTRAINT "UQ_4cf0b4a699cc3ec9b7731208c35" UNIQUE ("name"),
                CONSTRAINT "PK_b7818b6140a91907d79e0aba514" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."organizations_kind_enum" AS ENUM('DONOR', 'NGO')
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."organizations_status_enum" AS ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')
        `);
    await queryRunner.query(`
            CREATE TABLE "organizations" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(180) NOT NULL,
                "kind" "public"."organizations_kind_enum" NOT NULL,
                "status" "public"."organizations_status_enum" NOT NULL DEFAULT 'PENDING',
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_6b031fcd0863e3f6b44230163f9" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "donor_profile" (
                "userId" uuid NOT NULL,
                "address" character varying NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "deletedAt" TIMESTAMP,
                CONSTRAINT "PK_cbea2c73783c94b0edc66951f64" PRIMARY KEY ("userId")
            )
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."ngo_profile_verificationstatus_enum" AS ENUM('PENDING', 'VERIFIED', 'REJECTED')
        `);
    await queryRunner.query(`
            CREATE TABLE "ngo_profile" (
                "userId" uuid NOT NULL,
                "registration_number" character varying NOT NULL,
                "address" character varying NOT NULL,
                "verificationStatus" "public"."ngo_profile_verificationstatus_enum" NOT NULL DEFAULT 'PENDING',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "deletedAt" TIMESTAMP,
                CONSTRAINT "UQ_c49143b4dc8f1523ea9646316d5" UNIQUE ("registration_number"),
                CONSTRAINT "PK_e038267c32bcbf44abaec3e1f62" PRIMARY KEY ("userId")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "volunteer_availability" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "volunteer_id" uuid NOT NULL,
                "day_of_week" smallint NOT NULL,
                "start_time" TIME NOT NULL,
                "end_time" TIME NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_edb987bec308450b96f818b34a5" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."volunteer_profile_availability_enum" AS ENUM('AVAILABLE', 'UNAVAILABLE')
        `);
    await queryRunner.query(`
            CREATE TABLE "volunteer_profile" (
                "userId" uuid NOT NULL,
                "availability" "public"."volunteer_profile_availability_enum" NOT NULL DEFAULT 'AVAILABLE',
                "address" character varying NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "deletedAt" TIMESTAMP,
                CONSTRAINT "PK_ddf1cd326e14a1442214adab96d" PRIMARY KEY ("userId")
            )
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."users_role_enum" AS ENUM('ADMIN', 'DONOR', 'NGO', 'VOLUNTEER')
        `);
    await queryRunner.query(`
            CREATE TABLE "users" (
                "userId" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying NOT NULL,
                "email" character varying NOT NULL,
                "phone" character varying NOT NULL,
                "password" character varying NOT NULL,
                "role" "public"."users_role_enum" NOT NULL,
                "organization_id" uuid,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "deletedAt" TIMESTAMP,
                CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"),
                CONSTRAINT "UQ_a000cca60bcf04454e727699490" UNIQUE ("phone"),
                CONSTRAINT "PK_8bf09ba754322ab9c22a215c919" PRIMARY KEY ("userId")
            )
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."donations_unit_enum" AS ENUM('MEALS', 'BOXES', 'KG', 'LITRES')
        `);
    await queryRunner.query(`
            CREATE TABLE "donations" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "donor_user_id" uuid NOT NULL,
                "donor_organization_id" uuid,
                "category_id" uuid NOT NULL,
                "title" character varying(150) NOT NULL,
                "quantity" numeric(10, 2) NOT NULL,
                "unit" "public"."donations_unit_enum" NOT NULL,
                "pickup_address" text NOT NULL,
                "area" character varying(100) NOT NULL,
                "available_from" TIMESTAMP WITH TIME ZONE NOT NULL,
                "pickup_deadline" TIMESTAMP WITH TIME ZONE NOT NULL,
                "declared_use_by_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "status" character varying(24) NOT NULL DEFAULT 'DRAFT',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_donations_collection_dates" CHECK (
                    available_from < pickup_deadline
                    AND pickup_deadline <= declared_use_by_at
                ),
                CONSTRAINT "ck_donations_quantity_positive" CHECK (quantity > 0),
                CONSTRAINT "PK_c01355d6f6f50fc6d1b4a946abf" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "idx_donations_organization_created" ON "donations" ("donor_organization_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."reservations_status_enum" AS ENUM(
                'RESERVED',
                'ASSIGNED',
                'PICKED_UP',
                'DELIVERED',
                'CANCELLED',
                'EXPIRED',
                'FAILED'
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "reservations" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "donation_id" uuid NOT NULL,
                "ngo_id" uuid NOT NULL,
                "status" "public"."reservations_status_enum" NOT NULL DEFAULT 'RESERVED',
                "reserved_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "cancelled_at" TIMESTAMP WITH TIME ZONE,
                "cancellation_reason" text,
                "delivered_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_da95cef71b617ac35dc5bcda243" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_05e87246c3a60b089729915ba5" ON "reservations" ("ngo_id", "status")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_one_live_reservation_per_donation" ON "reservations" ("donation_id")
            WHERE status IN ('RESERVED', 'ASSIGNED', 'PICKED_UP')
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."ngo_volunteers_status_enum" AS ENUM('INVITED', 'ACTIVE', 'DECLINED', 'REMOVED')
        `);
    await queryRunner.query(`
            CREATE TABLE "ngo_volunteers" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "ngo_id" uuid NOT NULL,
                "volunteer_id" uuid NOT NULL,
                "status" "public"."ngo_volunteers_status_enum" NOT NULL DEFAULT 'INVITED',
                "invited_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "accepted_at" TIMESTAMP WITH TIME ZONE,
                "removed_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_52c3ee1e2b3e61c391901341c82" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "IDX_58d3a6ac0c0ab1cfd7604a4e35" ON "ngo_volunteers" ("ngo_id", "volunteer_id")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."collection_assignments_status_enum" AS ENUM(
                'OFFERED',
                'ACCEPTED',
                'DECLINED',
                'CANCELLED',
                'COMPLETED'
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "collection_assignments" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "reservation_id" uuid NOT NULL,
                "membership_id" uuid NOT NULL,
                "status" "public"."collection_assignments_status_enum" NOT NULL DEFAULT 'OFFERED',
                "assigned_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "accepted_at" TIMESTAMP WITH TIME ZONE,
                "ended_at" TIMESTAMP WITH TIME ZONE,
                "notes" text,
                CONSTRAINT "PK_874601a8c00cc63d1c1dfc91c48" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_676161af99b953262e2604faf3" ON "collection_assignments" ("membership_id", "status")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_one_live_assignment_per_reservation" ON "collection_assignments" ("reservation_id")
            WHERE status IN ('OFFERED', 'ACCEPTED')
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."delivery_records_status_enum" AS ENUM('REPORTED', 'CONFIRMED', 'DISPUTED')
        `);
    await queryRunner.query(`
            CREATE TABLE "delivery_records" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "reservation_id" uuid NOT NULL,
                "assignment_id" uuid NOT NULL,
                "reported_by" uuid NOT NULL,
                "delivered_quantity" numeric(10, 2) NOT NULL,
                "recipient_name" character varying NOT NULL,
                "reported_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "status" "public"."delivery_records_status_enum" NOT NULL DEFAULT 'REPORTED',
                "confirmed_by" uuid,
                "confirmed_at" TIMESTAMP WITH TIME ZONE,
                "dispute_reason" text,
                CONSTRAINT "UQ_f23d2f20151c35acb0dc8ff544e" UNIQUE ("reservation_id"),
                CONSTRAINT "UQ_977e0e0c4a1108542a7443bbdda" UNIQUE ("assignment_id"),
                CONSTRAINT "REL_f23d2f20151c35acb0dc8ff544" UNIQUE ("reservation_id"),
                CONSTRAINT "REL_977e0e0c4a1108542a7443bbdd" UNIQUE ("assignment_id"),
                CONSTRAINT "PK_b45e34cbecbf5c06be843fcd4fa" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            ALTER TABLE "donor_profile"
            ADD CONSTRAINT "FK_cbea2c73783c94b0edc66951f64" FOREIGN KEY ("userId") REFERENCES "users"("userId") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "ngo_profile"
            ADD CONSTRAINT "FK_e038267c32bcbf44abaec3e1f62" FOREIGN KEY ("userId") REFERENCES "users"("userId") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "volunteer_availability"
            ADD CONSTRAINT "FK_e951ac4ea05973452370605f2ac" FOREIGN KEY ("volunteer_id") REFERENCES "volunteer_profile"("userId") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "volunteer_profile"
            ADD CONSTRAINT "FK_ddf1cd326e14a1442214adab96d" FOREIGN KEY ("userId") REFERENCES "users"("userId") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "users"
            ADD CONSTRAINT "FK_21a659804ed7bf61eb91688dea7" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "donations"
            ADD CONSTRAINT "FK_7c86a86d7269a4c23b480672f7e" FOREIGN KEY ("donor_user_id") REFERENCES "users"("userId") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "donations"
            ADD CONSTRAINT "FK_043c251971311b9e28c41bbc2de" FOREIGN KEY ("donor_organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "donations"
            ADD CONSTRAINT "FK_3507ed119610bfeb04f897dc2b3" FOREIGN KEY ("category_id") REFERENCES "food_categories"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD CONSTRAINT "FK_62bd28455ebf1354d704657de41" FOREIGN KEY ("donation_id") REFERENCES "donations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "reservations"
            ADD CONSTRAINT "FK_eb972b67d50e6524e6a0b35d008" FOREIGN KEY ("ngo_id") REFERENCES "ngo_profile"("userId") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "ngo_volunteers"
            ADD CONSTRAINT "FK_bd8ecd6e1639891616048ad2aeb" FOREIGN KEY ("ngo_id") REFERENCES "ngo_profile"("userId") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "ngo_volunteers"
            ADD CONSTRAINT "FK_aa7953723702a950022a0d68bd3" FOREIGN KEY ("volunteer_id") REFERENCES "volunteer_profile"("userId") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "collection_assignments"
            ADD CONSTRAINT "FK_fe58186c84502c251caa50cce65" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "collection_assignments"
            ADD CONSTRAINT "FK_df758eae3e99c430c0366242e7b" FOREIGN KEY ("membership_id") REFERENCES "ngo_volunteers"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records"
            ADD CONSTRAINT "FK_f23d2f20151c35acb0dc8ff544e" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records"
            ADD CONSTRAINT "FK_977e0e0c4a1108542a7443bbdda" FOREIGN KEY ("assignment_id") REFERENCES "collection_assignments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records"
            ADD CONSTRAINT "FK_05589da72b5d6c78a9f0dc20211" FOREIGN KEY ("reported_by") REFERENCES "volunteer_profile"("userId") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records"
            ADD CONSTRAINT "FK_aa6dc8f1206e6c6944cd0b41008" FOREIGN KEY ("confirmed_by") REFERENCES "ngo_profile"("userId") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "delivery_records" DROP CONSTRAINT "FK_aa6dc8f1206e6c6944cd0b41008"
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records" DROP CONSTRAINT "FK_05589da72b5d6c78a9f0dc20211"
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records" DROP CONSTRAINT "FK_977e0e0c4a1108542a7443bbdda"
        `);
    await queryRunner.query(`
            ALTER TABLE "delivery_records" DROP CONSTRAINT "FK_f23d2f20151c35acb0dc8ff544e"
        `);
    await queryRunner.query(`
            ALTER TABLE "collection_assignments" DROP CONSTRAINT "FK_df758eae3e99c430c0366242e7b"
        `);
    await queryRunner.query(`
            ALTER TABLE "collection_assignments" DROP CONSTRAINT "FK_fe58186c84502c251caa50cce65"
        `);
    await queryRunner.query(`
            ALTER TABLE "ngo_volunteers" DROP CONSTRAINT "FK_aa7953723702a950022a0d68bd3"
        `);
    await queryRunner.query(`
            ALTER TABLE "ngo_volunteers" DROP CONSTRAINT "FK_bd8ecd6e1639891616048ad2aeb"
        `);
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP CONSTRAINT "FK_eb972b67d50e6524e6a0b35d008"
        `);
    await queryRunner.query(`
            ALTER TABLE "reservations" DROP CONSTRAINT "FK_62bd28455ebf1354d704657de41"
        `);
    await queryRunner.query(`
            ALTER TABLE "donations" DROP CONSTRAINT "FK_3507ed119610bfeb04f897dc2b3"
        `);
    await queryRunner.query(`
            ALTER TABLE "donations" DROP CONSTRAINT "FK_043c251971311b9e28c41bbc2de"
        `);
    await queryRunner.query(`
            ALTER TABLE "donations" DROP CONSTRAINT "FK_7c86a86d7269a4c23b480672f7e"
        `);
    await queryRunner.query(`
            ALTER TABLE "users" DROP CONSTRAINT "FK_21a659804ed7bf61eb91688dea7"
        `);
    await queryRunner.query(`
            ALTER TABLE "volunteer_profile" DROP CONSTRAINT "FK_ddf1cd326e14a1442214adab96d"
        `);
    await queryRunner.query(`
            ALTER TABLE "volunteer_availability" DROP CONSTRAINT "FK_e951ac4ea05973452370605f2ac"
        `);
    await queryRunner.query(`
            ALTER TABLE "ngo_profile" DROP CONSTRAINT "FK_e038267c32bcbf44abaec3e1f62"
        `);
    await queryRunner.query(`
            ALTER TABLE "donor_profile" DROP CONSTRAINT "FK_cbea2c73783c94b0edc66951f64"
        `);
    await queryRunner.query(`
            DROP TABLE "delivery_records"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."delivery_records_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_one_live_assignment_per_reservation"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_676161af99b953262e2604faf3"
        `);
    await queryRunner.query(`
            DROP TABLE "collection_assignments"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."collection_assignments_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_58d3a6ac0c0ab1cfd7604a4e35"
        `);
    await queryRunner.query(`
            DROP TABLE "ngo_volunteers"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."ngo_volunteers_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_one_live_reservation_per_donation"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_05e87246c3a60b089729915ba5"
        `);
    await queryRunner.query(`
            DROP TABLE "reservations"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."reservations_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."idx_donations_organization_created"
        `);
    await queryRunner.query(`
            DROP TABLE "donations"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."donations_unit_enum"
        `);
    await queryRunner.query(`
            DROP TABLE "users"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."users_role_enum"
        `);
    await queryRunner.query(`
            DROP TABLE "volunteer_profile"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."volunteer_profile_availability_enum"
        `);
    await queryRunner.query(`
            DROP TABLE "volunteer_availability"
        `);
    await queryRunner.query(`
            DROP TABLE "ngo_profile"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."ngo_profile_verificationstatus_enum"
        `);
    await queryRunner.query(`
            DROP TABLE "donor_profile"
        `);
    await queryRunner.query(`
            DROP TABLE "organizations"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."organizations_status_enum"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."organizations_kind_enum"
        `);
    await queryRunner.query(`
            DROP TABLE "food_categories"
        `);
  }
}
