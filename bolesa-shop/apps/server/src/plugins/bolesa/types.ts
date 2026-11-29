import { ID } from '@vendure/core';

export interface BolesaPluginOptions {
    /**
     * Default Partner API base URL (no trailing slash). Overridable per connection.
     * Example: https://api.example.com/api/pcl/v1
     */
    apiBaseUrl: string;
    /** AES secret for DefaultEncryptionStrategy / token encryption. Prefer env. */
    encryptionSecret: string;
    /** Cache TTL for rate lookups in ms. Default 10 minutes. */
    rateCacheTtlMs?: number;
    /** Default country for geo/shipping (ISO 2). */
    defaultCountryCode?: string;
    /** How often reconciliation runs (cron). Default every 15 minutes. */
    reconcileSchedule?: string;
    /** Per-channel open-shipment page size during reconcile. Default 100. */
    reconcileBatchSize?: number;
    /** Max reconcile pages per channel per run. Default 10 (≤1000 rows/channel). */
    reconcileMaxBatches?: number;
    /** Shop city-search rate limit (per channel). Default 30 / 60s. */
    citySearchRateLimit?: { maxRequests: number; windowMs: number };
    /** Age (ms) after which requested/cancel_requested count as stuck in ops health. Default 30m. */
    stuckShipmentThresholdMs?: number;
}

export type BolesaShipmentSyncStatus =
    | 'requested'
    | 'awaiting_bolesa'
    | 'created'
    | 'failed'
    /** JobQueue create retries exhausted — needs Admin retry (not auto-recovered). */
    | 'retry_exhausted'
    | 'cancel_requested'
    /** JobQueue cancel retries exhausted — needs Admin cancel retry (not auto-recovered). */
    | 'cancel_retry_exhausted'
    | 'canceled'
    | 'abandoned';

export type CodCollectionStatus = 'pending' | 'collected' | 'not_collected';
export type CodRemittanceStatus = 'unknown' | 'remitted' | 'reversed';
export type PaymentPreference = 'cod' | 'prepaid';

export interface PersistedBolesaQuote {
    serviceSlug: string;
    carrierName?: string;
    /** Amount charged to the customer, including profit. */
    priceMinor: number;
    /** Live carrier amount before the store's profit. */
    carrierPriceMinor?: number;
    profitMinor?: number;
    currencyCode: string;
    codFeeMinor?: number;
    paymentPreference: PaymentPreference;
    capturedAt: string;
}

export interface BolesaCityResult {
    name: string;
    resolutionHash: string;
    countryCode?: string;
    governorate?: string;
    district?: string;
}

export interface BolesaServiceOption {
    slug: string;
    carrierName?: string;
    /** English service label from Partner, when it differs from the carrier name. */
    label?: string;
    logoUrl?: string;
    ccPrice?: number;
    codPrice?: number;
    codCollectionFee?: number;
    /**
     * ISO currency of `ccPrice` / `codPrice` from Partner `price.currency`.
     * Absent when Partner did not name a currency. Never inferred.
     */
    currencyCode?: string;
    labels?: Record<string, string>;
}

/** One priced carrier the shopper can choose. No fee breakdown or address ids. */
export interface BolesaServiceChoice {
    slug: string;
    name: string;
    label?: string;
    logoUrl?: string;
    priceMinor: number;
}

export interface BolesaCreateAwbInput {
    orderNumber: string;
    carrierServiceSlug: string;
    shipmentType: 'domestic' | 'international';
    shipmentOperation: 'ship' | 'return' | 'exchange';
    shipmentCategory: 'dry' | 'heavy' | 'cold';
    paymentType: 'cc' | 'cod';
    codAmount?: number;
    weightKg: number;
    /** Wizard simple mode. Egypt domestic carriers reject more than one piece. */
    numberOfPieces?: number;
    shipper: BolesaInlineAddress;
    consignee: BolesaInlineAddress;
    description?: string;
    /** Merchant policy. Omitted Partner requests leave the open fee at 0. */
    allowOpen?: boolean;
    meta: Record<string, string | number | boolean>;
    parcels?: Array<{ actual_weight?: number; weight?: number }>;
}

export interface BolesaInlineAddress {
    name: string;
    phone: string;
    country_code: string;
    resolution_hash: string;
    address_line: string;
    email?: string;
    company_name?: string;
    zip_code?: string;
    /** Required by Partner API when country_code is SA (max 10). */
    sa_short_address?: string;
}

export interface BolesaAwb {
    trackingNumber: string;
    awbReference?: string;
    orderNumber?: string;
    statusCode?: string;
    paymentType?: string;
    codAmount?: number;
    carrierServiceSlug?: string;
    labelUrl?: string | null;
    isDelivered?: boolean;
    isCanceled?: boolean;
    issuingFees?: unknown;
    meta?: Record<string, unknown>;
}

/** Partner GET /awbs/{tn}/tracking event (normalized). */
export interface BolesaTrackingEvent {
    statusCode: string | null;
    carrierStatus: string | null;
    description: string | null;
    location: string | null;
    time: string | null;
}

/** Partner GET /awbs/{tn}/tracking body (after success envelope unwrap). */
export interface BolesaTrackingSnapshot {
    trackingNumber: string;
    statusCode: string | null;
    isDelivered: boolean;
    events: BolesaTrackingEvent[];
}

export interface BolesaApiErrorBody {
    success: false;
    code?: string;
    message?: string;
    errors?: unknown;
}

export interface CreateAwbJobData {
    fulfillmentId: ID;
    channelId: ID;
    attempt: number;
}

export interface CancelAwbJobData {
    fulfillmentId: ID;
    channelId: ID;
    trackingNumber: string;
    /** Snapshot of shipment.attempt at enqueue time (cancel idempotency key). */
    attempt: number;
}

export interface ApplyStatusJobData {
    channelId: ID;
    trackingNumber: string;
    observedAt?: string;
    /**
     * When true, Partner pulls the carrier first (`?refresh=true`, at most once per minute).
     * Reconcile leaves this false and reads the status Bolesa already stored.
     */
    refresh?: boolean;
}
