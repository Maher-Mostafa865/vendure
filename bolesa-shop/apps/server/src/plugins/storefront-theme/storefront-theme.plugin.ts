import { PluginCommonModule, RuntimeVendureConfig, VendurePlugin } from '@vendure/core';

import { adminApiExtensions, shopApiExtensions } from './api/api-extensions';
import { StorefrontThemeAdminResolver } from './api/storefront-theme-admin.resolver';
import { StorefrontThemeShopResolver } from './api/storefront-theme-shop.resolver';
import { StorefrontTheme } from './entities/storefront-theme.entity';
import { storefrontThemePermission } from './permissions';
import { StorefrontThemeService } from './services/storefront-theme.service';

@VendurePlugin({
    imports: [PluginCommonModule],
    entities: [StorefrontTheme],
    providers: [StorefrontThemeService],
    adminApiExtensions: {
        schema: adminApiExtensions,
        resolvers: [StorefrontThemeAdminResolver],
    },
    shopApiExtensions: {
        schema: shopApiExtensions,
        resolvers: [StorefrontThemeShopResolver],
    },
    compatibility: '^3.0.0',
    dashboard: './dashboard/index.tsx',
    configuration: (config: RuntimeVendureConfig) => {
        const permissionKey = (permission: unknown): string =>
            ((permission as { getMetadata?: () => Array<{ name: string }> }).getMetadata?.() ?? [])
                .map(metadata => metadata.name)
                .sort()
                .join(',');
        const permissions = config.authOptions.customPermissions ?? [];
        const key = permissionKey(storefrontThemePermission);
        if (!permissions.some(permission => permission === storefrontThemePermission || permissionKey(permission) === key)) {
            permissions.push(storefrontThemePermission);
        }
        config.authOptions.customPermissions = permissions;
        return config;
    },
})
export class StorefrontThemePlugin {}
