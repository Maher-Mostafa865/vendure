import { Injectable } from '@nestjs/common';
import {
    ChannelService,
    Logger,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

import { themeToCss } from '../color/css';
import {
    DEFAULT_DARK,
    DEFAULT_LIGHT,
    THEME_VERSION,
    type ColorScheme,
} from '../color/tokens';
import {
    mergeScheme,
    overridesFromEdited,
    parseSchemeInput,
    resolveSchemes,
    sanitizeOverrides,
    ThemeColorError,
} from '../color/theme-state';
import { StorefrontTheme } from '../entities/storefront-theme.entity';
import { postStorefrontRevalidation } from '../../storefront-revalidation/post-storefront-revalidation';

const loggerCtx = 'StorefrontThemeService';

export interface StorefrontThemeView {
    channelId: string;
    customized: boolean;
    version: number;
    revision: string;
    light: ColorScheme;
    dark: ColorScheme;
    defaultsLight: ColorScheme;
    defaultsDark: ColorScheme;
    previewUrl: string | null;
}

@Injectable()
export class StorefrontThemeService {
    constructor(
        private connection: TransactionalConnection,
        private channelService: ChannelService,
    ) {}

    /**
     * One palette per channel. The join predicate is the same rule as
     * themeForChannel: a row is visible only for a channel linked in the join table.
     */
    async getForChannel(ctx: RequestContext): Promise<StorefrontTheme | null> {
        return this.connection.rawConnection
            .getRepository(StorefrontTheme)
            .createQueryBuilder('theme')
            .innerJoin('theme.channels', 'channel', 'channel.id = :channelId', {
                channelId: ctx.channelId,
            })
            .orderBy('theme.id', 'ASC')
            .getOne();
    }

    async getView(ctx: RequestContext): Promise<StorefrontThemeView> {
        return this.toView(ctx, await this.getForChannel(ctx));
    }

    async getShopCss(ctx: RequestContext): Promise<{ version: number; css: string }> {
        const entity = await this.getForChannel(ctx);
        const resolved = resolveSchemes(entity);
        return {
            version: entity?.configVersion ?? THEME_VERSION,
            css: themeToCss(resolved.lightOverrides, resolved.darkOverrides),
        };
    }

    async update(ctx: RequestContext, input: { light?: unknown; dark?: unknown }): Promise<StorefrontThemeView> {
        const light = mergeScheme(DEFAULT_LIGHT, this.parse(input.light, 'light'));
        const dark = mergeScheme(DEFAULT_DARK, this.parse(input.dark, 'dark'));
        const entity = await this.saveOverrides(ctx, light, dark);
        await this.refreshStorefront();
        return this.toView(ctx, entity);
    }

    async reset(ctx: RequestContext): Promise<StorefrontThemeView> {
        const entity = await this.saveOverrides(ctx, DEFAULT_LIGHT, DEFAULT_DARK);
        await this.refreshStorefront();
        return this.toView(ctx, entity);
    }

    private async saveOverrides(
        ctx: RequestContext,
        light: ColorScheme,
        dark: ColorScheme,
    ): Promise<StorefrontTheme> {
        const overrides = overridesFromEdited(light, dark);
        let entity = await this.getForChannel(ctx);
        if (!entity) {
            entity = new StorefrontTheme({
                configVersion: THEME_VERSION,
                light: {},
                dark: {},
            });
            await this.channelService.assignToCurrentChannel(entity, ctx);
        }
        entity.configVersion = THEME_VERSION;
        entity.light = overrides.light;
        entity.dark = overrides.dark;
        return this.connection.getRepository(ctx, StorefrontTheme).save(entity);
    }

    private toView(ctx: RequestContext, entity: StorefrontTheme | null): StorefrontThemeView {
        const resolved = resolveSchemes(
            entity
                ? {
                      light: sanitizeOverrides(entity.light),
                      dark: sanitizeOverrides(entity.dark),
                  }
                : null,
        );
        return {
            channelId: String(ctx.channelId),
            customized: resolved.customized,
            version: entity?.configVersion ?? THEME_VERSION,
            revision: entity?.updatedAt ? new Date(entity.updatedAt).toISOString() : 'default',
            light: resolved.light,
            dark: resolved.dark,
            defaultsLight: DEFAULT_LIGHT,
            defaultsDark: DEFAULT_DARK,
            previewUrl: previewUrl(),
        };
    }

    private parse(input: unknown, label: string) {
        try {
            return parseSchemeInput(input, label);
        } catch (error) {
            if (error instanceof ThemeColorError) {
                throw new UserInputError(error.message);
            }
            throw error;
        }
    }

    private async refreshStorefront(): Promise<void> {
        try {
            await postStorefrontRevalidation(['storefront-theme'], {
                url: process.env.STOREFRONT_REVALIDATE_URL,
                secret: process.env.STOREFRONT_REVALIDATION_SECRET,
            });
        } catch (error) {
            Logger.warn(
                `Storefront theme cache refresh failed: ${(error as Error).message}`,
                loggerCtx,
            );
        }
    }
}

function previewUrl(): string | null {
    const base = process.env.STOREFRONT_URL?.trim();
    if (!base) {
        return null;
    }
    return `${base.replace(/\/$/, '')}/en/theme-preview`;
}
