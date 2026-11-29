import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';

import { storefrontThemePermission } from '../permissions';
import { StorefrontThemeService } from '../services/storefront-theme.service';

@Resolver()
export class StorefrontThemeAdminResolver {
    constructor(private themeService: StorefrontThemeService) {}

    @Query()
    @Allow(storefrontThemePermission.Read)
    storefrontTheme(@Ctx() ctx: RequestContext) {
        return this.themeService.getView(ctx);
    }

    @Transaction()
    @Mutation()
    @Allow(storefrontThemePermission.Write)
    updateStorefrontTheme(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: { presetId?: string | null; light: unknown; dark: unknown } },
    ) {
        return this.themeService.update(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(storefrontThemePermission.Write)
    resetStorefrontTheme(@Ctx() ctx: RequestContext) {
        return this.themeService.reset(ctx);
    }
}
