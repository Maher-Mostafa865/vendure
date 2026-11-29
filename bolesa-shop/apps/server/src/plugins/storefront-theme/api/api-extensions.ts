import gql from 'graphql-tag';

export const adminApiExtensions = gql`
    type StorefrontTheme {
        channelId: String!
        presetId: String!
        presetKnown: Boolean!
        customized: Boolean!
        version: Int!
        revision: String!
        light: JSON!
        dark: JSON!
        defaultsLight: JSON!
        defaultsDark: JSON!
        presetLibrary: JSON!
        previewUrl: String
    }

    input UpdateStorefrontThemeInput {
        presetId: String
        light: JSON!
        dark: JSON!
    }

    extend type Query {
        storefrontTheme: StorefrontTheme!
    }

    extend type Mutation {
        updateStorefrontTheme(input: UpdateStorefrontThemeInput!): StorefrontTheme!
        resetStorefrontTheme: StorefrontTheme!
    }
`;

export const shopApiExtensions = gql`
    type StorefrontTheme {
        version: Int!
        css: String!
    }

    extend type Query {
        storefrontTheme: StorefrontTheme!
    }
`;
