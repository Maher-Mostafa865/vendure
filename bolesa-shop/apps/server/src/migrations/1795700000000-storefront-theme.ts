import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Per-channel storefront color overrides.
 * Empty JSON means the storefront stylesheet defaults stay in effect.
 */
export class StorefrontTheme1795700000000 implements MigrationInterface {
    name = 'StorefrontTheme1795700000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "storefront_theme" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "configVersion" integer NOT NULL DEFAULT 1,
                "light" text,
                "dark" text,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_storefront_theme" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "storefront_theme_channels_channel" (
                "storefrontThemeId" integer NOT NULL,
                "channelId" integer NOT NULL,
                CONSTRAINT "PK_storefront_theme_channels" PRIMARY KEY ("storefrontThemeId", "channelId")
            )
        `);
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_storefront_theme_ch_theme" ON "storefront_theme_channels_channel" ("storefrontThemeId")`,
        );
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_storefront_theme_ch_channel" ON "storefront_theme_channels_channel" ("channelId")`,
        );
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "storefront_theme_channels_channel"
                ADD CONSTRAINT "FK_storefront_theme_ch_theme"
                FOREIGN KEY ("storefrontThemeId") REFERENCES "storefront_theme"("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `);
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "storefront_theme_channels_channel"
                ADD CONSTRAINT "FK_storefront_theme_ch_channel"
                FOREIGN KEY ("channelId") REFERENCES "channel"("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "storefront_theme_channels_channel" DROP CONSTRAINT IF EXISTS "FK_storefront_theme_ch_channel"
        `);
        await queryRunner.query(`
            ALTER TABLE "storefront_theme_channels_channel" DROP CONSTRAINT IF EXISTS "FK_storefront_theme_ch_theme"
        `);
        await queryRunner.query(`DROP TABLE IF EXISTS "storefront_theme_channels_channel"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "storefront_theme"`);
    }
}
