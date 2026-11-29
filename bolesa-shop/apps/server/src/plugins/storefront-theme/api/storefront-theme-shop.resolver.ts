import { Query, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext } from '@vendure/core';

import { StorefrontThemeService } from '../services/storefront-theme.service';

@Resolver()
export class StorefrontThemeShopResolver {
    constructor(private themeService: StorefrontThemeService) {}

    @Query()
    storefrontTheme(@Ctx() ctx: RequestContext) {
        return this.themeService.getShopCss(ctx);
    }
}
