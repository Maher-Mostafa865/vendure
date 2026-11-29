import { Inject, Injectable, Optional } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { CollectorService } from 'nestlens';

import { BOLESA_PLUGIN_OPTIONS, loggerCtx } from '../constants';
import {
    BolesaApiErrorBody,
    BolesaAwb,
    BolesaCityResult,
    BolesaCreateAwbInput,
    BolesaPluginOptions,
    BolesaServiceOption,
    BolesaTrackingEvent,
    BolesaTrackingSnapshot,
} from '../types';
import { finitePrice, pricePresence, PricePresence } from '../util/shipping-diagnostics';

export class BolesaApiError extends Error {
    constructor(
        public readonly code: string,
        message: string,
        public readonly status: number,
        public readonly body?: unknown,
    ) {
        super(message);
        this.name = 'BolesaApiError';
    }

    get isRetryable(): boolean {
        return this.status >= 500 || this.status === 409;
    }

    get isDefiniteFailure(): boolean {
        return this.status >= 400 && this.status < 500 && this.status !== 409;
    }

    /** What was sent to Partner, and what Partner returned. The token is not included. */
    exchange?: PartnerExchange;

    /** Code, summary, and any field errors Partner returned (for example number_of_pieces). */
    detail(): string {
        const lines = [`${this.code}: ${this.message}`];
        const errors = (this.body as { errors?: unknown } | undefined)?.errors;
        if (Array.isArray(errors)) {
            for (const msg of errors) {
                if (typeof msg === 'string' && msg.trim()) {
                    lines.push(msg.trim());
                }
            }
        } else if (errors && typeof errors === 'object') {
            for (const [key, value] of Object.entries(errors as Record<string, unknown>)) {
                const msgs = Array.isArray(value) ? value : [value];
                for (const msg of msgs) {
                    if (typeof msg === 'string' && msg.trim()) {
                        lines.push(`${key}: ${msg.trim()}`);
                    }
                }
            }
        }
        return lines.join(' — ');
    }
}

export interface PartnerExchange {
    request: {
        method: string;
        path: string;
        query?: Record<string, string>;
        body?: unknown;
        idempotencyKey?: string;
    };
    response: {
        status: number;
        body: unknown;
    };
}

export interface BolesaRequestAuth {
    apiBaseUrl: string;
    token: string;
}

export interface ServiceOptionPriceState {
    slug: string;
    ccPrice: PricePresence;
    codPrice: PricePresence;
}

export interface ServiceOptionsObservation {
    httpStatus: number;
    services: BolesaServiceOption[];
    rawPrices: ServiceOptionPriceState[];
}

@Injectable()
export class BolesaClient {
    constructor(
        @Inject(BOLESA_PLUGIN_OPTIONS) private options: BolesaPluginOptions,
        @Optional() @Inject(CollectorService) private nestLens?: CollectorService,
    ) {}

    async me(auth: BolesaRequestAuth): Promise<unknown> {
        return this.request(auth, 'GET', '/me');
    }

    /** GET /services. Catalogue only — prices here are not checkout prices. */
    async listAccountServices(
        auth: BolesaRequestAuth,
    ): Promise<Array<{ slug: string; name: string; logoUrl?: string }>> {
        const data = await this.request<any>(auth, 'GET', '/services');
        const rows = (data?.services ?? []) as any[];
        return rows
            .map(row => ({
                slug: String(row?.slug ?? ''),
                name: String(row?.labels?.en ?? row?.carrier?.name ?? row?.slug ?? ''),
                logoUrl: typeof row?.carrier?.logo === 'string' ? row.carrier.logo : undefined,
            }))
            .filter(row => row.slug);
    }

    async searchCities(auth: BolesaRequestAuth, query: string): Promise<BolesaCityResult[]> {
        const data = await this.request<any>(auth, 'POST', '/geo/cities/search', { query });
        const rows = Array.isArray(data) ? data : (data?.cities ?? data?.items ?? []);
        return (rows as any[]).map(row => {
            const name = String(
                row.name ?? row.name_en ?? row.name_ar ?? row.city_name ?? '',
            );
            const ancestors = String(row.ancestors_label_en ?? row.ancestors_label_ar ?? '');
            return {
                name,
                resolutionHash: String(row.resolution_hash ?? row.resolutionHash ?? ''),
                countryCode: row.country_code ?? row.countryCode,
                governorate: row.governorate ?? row.admin1_name ?? ancestors.split(',')[1]?.trim(),
                district: row.district ?? row.admin2_name ?? ancestors.split(',')[0]?.trim(),
            };
        }).filter(c => c.name && c.resolutionHash);
    }

    async serviceOptions(
        auth: BolesaRequestAuth,
        body: Record<string, unknown>,
    ): Promise<BolesaServiceOption[]> {
        const observed = await this.observeServiceOptions(auth, body);
        return observed.services;
    }

    /**
     * Partner `/services/options` plus raw price presence.
     * HTTP failures throw {@link BolesaApiError} and do not become a zero price.
     */
    async observeServiceOptions(
        auth: BolesaRequestAuth,
        body: Record<string, unknown>,
    ): Promise<ServiceOptionsObservation> {
        Logger.info(`Bolesa POST /services/options ${JSON.stringify(body)}`, loggerCtx);
        const raw = await this.requestRaw(auth, 'POST', '/services/options', body);
        Logger.info(`Bolesa POST /services/options -> ${raw.status}`, loggerCtx);
        const data = (raw.data?.data ?? raw.data) as any;
        const rows = (data?.services ?? []) as any[];
        const mapped = rows.map(mapServiceOption).filter(row => row.option.slug);
        return {
            httpStatus: raw.status,
            services: mapped.map(row => row.option),
            rawPrices: mapped.map(row => ({
                slug: row.option.slug,
                ccPrice: row.ccPrice,
                codPrice: row.codPrice,
            })),
        };
    }

    async createAwb(
        auth: BolesaRequestAuth,
        input: BolesaCreateAwbInput,
        idempotencyKey: string,
    ): Promise<{ status: 'created' | 'queued'; awbs: BolesaAwb[]; correlationId?: string; exchange: PartnerExchange }> {
        const body = {
            shipment_type: input.shipmentType,
            shipment_operation: input.shipmentOperation,
            shipment_category: input.shipmentCategory,
            carrier_service_slug: input.carrierServiceSlug,
            payment_type: input.paymentType,
            cod_amount: input.codAmount,
            weight: input.weightKg,
            number_of_pieces: input.numberOfPieces ?? 1,
            order_number: input.orderNumber,
            description: input.description,
            allow_open: input.allowOpen === true,
            meta: input.meta,
            parcels: input.parcels,
            shipper: input.shipper,
            consignees: [input.consignee],
        };
        const raw = await this.requestRaw(
            auth,
            'POST',
            '/awbs',
            body,
            { 'Idempotency-Key': idempotencyKey },
            60_000,
        );
        if (raw.status === 202) {
            return {
                status: 'queued',
                awbs: [],
                correlationId: raw.data?.data?.correlation_id ?? raw.data?.correlation_id,
                exchange: raw.exchange,
            };
        }
        const awbsRaw = raw.data?.data?.awbs ?? raw.data?.awbs ?? [];
        return {
            status: 'created',
            awbs: (awbsRaw as any[]).map(mapAwb),
            exchange: raw.exchange,
        };
    }

    async getAwb(auth: BolesaRequestAuth, trackingNumber: string): Promise<BolesaAwb | null> {
        try {
            const data = await this.request<any>(auth, 'GET', `/awbs/${encodeURIComponent(trackingNumber)}`);
            const awb = data?.awb ?? data;
            return awb ? mapAwb(awb) : null;
        } catch (e) {
            if (e instanceof BolesaApiError && e.status === 404) {
                return null;
            }
            throw e;
        }
    }

    async findAwbsByMeta(
        auth: BolesaRequestAuth,
        metaKey: string,
        metaValue: string,
    ): Promise<BolesaAwb[]> {
        const qs = new URLSearchParams({ [`meta[${metaKey}]`]: metaValue });
        const data = await this.request<any>(auth, 'GET', `/awbs?${qs.toString()}`);
        // Partner may return the page as a bare array under `data`, or `{ items|awbs }`.
        const items = Array.isArray(data)
            ? data
            : (data?.items ?? data?.awbs ?? data?.data ?? []);
        return (Array.isArray(items) ? items : []).map(mapAwb).filter(a => a.trackingNumber);
    }

    async cancelAwb(
        auth: BolesaRequestAuth,
        trackingNumber: string,
        idempotencyKey: string,
    ): Promise<{ status: string; refund?: { amount: number; currency: string } | null }> {
        const data = await this.request<any>(
            auth,
            'POST',
            `/awbs/${encodeURIComponent(trackingNumber)}/cancel`,
            {},
            { 'Idempotency-Key': idempotencyKey },
            60_000,
        );
        return {
            status: data?.status ?? 'canceled',
            refund: data?.refund ?? null,
        };
    }

    /**
     * Partner tracking history. `refresh=true` asks Bolesa to poll the carrier first
     * (rate-limited to once per 60s per AWB on the Partner side).
     */
    async getTracking(
        auth: BolesaRequestAuth,
        trackingNumber: string,
        refresh = false,
    ): Promise<BolesaTrackingSnapshot> {
        const q = refresh ? '?refresh=true' : '';
        const data = await this.request<any>(
            auth,
            'GET',
            `/awbs/${encodeURIComponent(trackingNumber)}/tracking${q}`,
            undefined,
            undefined,
            refresh ? 60_000 : 15_000,
        );
        return mapTracking(data, trackingNumber);
    }

    private async request<T>(
        auth: BolesaRequestAuth,
        method: string,
        path: string,
        body?: unknown,
        extraHeaders?: Record<string, string>,
        timeoutMs = 15_000,
    ): Promise<T> {
        const raw = await this.requestRaw(auth, method, path, body, extraHeaders, timeoutMs);
        return (raw.data?.data ?? raw.data) as T;
    }

    private async requestRaw(
        auth: BolesaRequestAuth,
        method: string,
        path: string,
        body?: unknown,
        extraHeaders?: Record<string, string>,
        timeoutMs = 15_000,
    ): Promise<{ status: number; data: any; headers: Headers; exchange: PartnerExchange }> {
        const base = (auth.apiBaseUrl || this.options.apiBaseUrl).replace(/\/$/, '');
        const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
        const headers: Record<string, string> = {
            Accept: 'application/json',
            'XP-Api-Token': auth.token,
            ...(extraHeaders ?? {}),
        };
        if (body !== undefined) {
            headers['Content-Type'] = 'application/json';
        }

        const startedAt = Date.now();
        const exchange = partnerExchange(method, url, path, body, extraHeaders);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        let response: Response;
        try {
            response = await fetch(url, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: controller.signal,
            });
        } catch (e: any) {
            clearTimeout(timeout);
            Logger.error(`Bolesa request failed: ${method} ${path}: ${e?.message}`, loggerCtx);
            exchange.response = { status: 503, body: { message: e?.message ?? 'Network error' } };
            this.recordPartnerCall(method, url, path, body, extraHeaders, startedAt, {
                error: e?.message ?? 'Network error',
                responseBody: exchange.response.body,
                statusCode: 503,
            });
            const error = new BolesaApiError('network_error', e?.message ?? 'Network error', 503);
            error.exchange = exchange;
            throw error;
        }
        clearTimeout(timeout);

        let data: any = null;
        const text = await response.text();
        try {
            data = text ? JSON.parse(text) : null;
        } catch {
            data = { raw: text };
        }

        if (!response.ok || data?.success === false) {
            const err = data as BolesaApiErrorBody;
            const code = err?.code ?? `http_${response.status}`;
            const message = err?.message ?? `Bolesa API error ${response.status}`;
            Logger.warn(`Bolesa ${method} ${path} -> ${response.status} ${code}`, loggerCtx);
            exchange.response = { status: response.status, body: data };
            this.recordPartnerCall(method, url, path, body, extraHeaders, startedAt, {
                statusCode: response.status,
                responseBody: data,
                error: message,
            });
            const error = new BolesaApiError(code, message, response.status, data);
            error.exchange = exchange;
            throw error;
        }

        exchange.response = { status: response.status, body: data };
        this.recordPartnerCall(method, url, path, body, extraHeaders, startedAt, {
            statusCode: response.status,
            responseBody: data,
        });
        return { status: response.status, data, headers: response.headers, exchange };
    }

    /**
     * NestLens watches Axios, and this client uses fetch, so partner calls
     * never appeared under HTTP Client. Record each call directly.
     * The API token stays in the request header and out of the entry.
     */
    private recordPartnerCall(
        method: string,
        url: string,
        path: string,
        requestBody: unknown,
        extraHeaders: Record<string, string> | undefined,
        startedAt: number,
        outcome: { statusCode?: number; responseBody?: unknown; error?: string },
    ): void {
        if (!this.nestLens) {
            return;
        }
        const recorded = recordedPartnerCall(url, path, requestBody, extraHeaders);
        try {
            const pending = this.nestLens.collect('http-client', {
                method,
                url: recorded.url,
                hostname: recorded.hostname,
                path: recorded.path,
                requestHeaders: recorded.requestHeaders,
                requestBody: recorded.requestBody,
                statusCode: outcome.statusCode,
                responseBody: outcome.responseBody,
                duration: Date.now() - startedAt,
                error: outcome.error,
            });
            void Promise.resolve(pending).catch(() => undefined);
        } catch {
            // A failed recording must not change the partner response.
        }
    }
}

/** Query string decoded, and a GET with no body shows those params in NestLens. */
export function recordedPartnerCall(
    url: string,
    path: string,
    requestBody: unknown,
    extraHeaders?: Record<string, string>,
): {
    url: string;
    hostname?: string;
    path: string;
    requestBody?: unknown;
    requestHeaders?: Record<string, string>;
} {
    let hostname: string | undefined;
    let recordedPath = path;
    let query: Record<string, string> | undefined;
    try {
        const parsed = new URL(url);
        hostname = parsed.hostname;
        const params = Object.fromEntries(parsed.searchParams);
        query = Object.keys(params).length > 0 ? params : undefined;
        recordedPath = decodeURIComponent(path);
    } catch {
        hostname = undefined;
    }
    const headers = extraHeaders
        ? Object.fromEntries(
              Object.entries(extraHeaders).filter(([key]) => key.toLowerCase() !== 'xp-api-token'),
          )
        : undefined;
    return {
        url,
        hostname,
        path: recordedPath,
        requestBody: requestBody !== undefined ? requestBody : query,
        requestHeaders: headers && Object.keys(headers).length > 0 ? headers : undefined,
    };
}

export function partnerExchange(
    method: string,
    url: string,
    path: string,
    body: unknown,
    extraHeaders?: Record<string, string>,
): PartnerExchange {
    const recordedPath = path.split('?')[0] || path;
    let query: Record<string, string> | undefined;
    try {
        const params = Object.fromEntries(new URL(url).searchParams);
        query = Object.keys(params).length > 0 ? params : undefined;
    } catch {
        query = undefined;
    }
    return {
        request: {
            method,
            path: recordedPath,
            query,
            body,
            idempotencyKey: extraHeaders?.['Idempotency-Key'],
        },
        response: { status: 0, body: null },
    };
}

export function mapServiceOption(raw: any): {
    option: BolesaServiceOption;
    ccPrice: PricePresence;
    codPrice: PricePresence;
} {
    const ccPrice = pricePresence(raw?.cc_price);
    const codPrice = pricePresence(raw?.cod_price);
    return {
        ccPrice,
        codPrice,
        option: {
            slug: String(raw?.slug ?? ''),
            carrierName: raw?.carrier?.name ?? raw?.carrier_name ?? raw?.labels?.en,
            label: typeof raw?.labels?.en === 'string' ? raw.labels.en : undefined,
            logoUrl: typeof raw?.carrier?.logo === 'string' ? raw.carrier.logo : undefined,
            ccPrice: finitePrice(raw?.cc_price),
            codPrice: finitePrice(raw?.cod_price),
            codCollectionFee: finitePrice(raw?.cod_collection_fee),
            currencyCode: partnerPriceCurrency(raw),
            labels: raw?.labels,
        },
    };
}

/** Partner names the currency on `price.currency`. Amounts are 2-decimal major units. */
export function partnerPriceCurrency(raw: any): string | undefined {
    const candidates = [
        raw?.price?.currency,
        raw?.prices_by_address?.[0]?.price?.currency,
        raw?.currency,
    ];
    for (const value of candidates) {
        if (typeof value === 'string' && /^[A-Za-z]{3}$/.test(value.trim())) {
            return value.trim().toUpperCase();
        }
    }
    return undefined;
}

function mapAwb(row: any): BolesaAwb {
    return {
        trackingNumber: String(row.tracking_number ?? row.trackingNumber ?? ''),
        awbReference: row.awb_reference ?? row.awbReference,
        orderNumber: row.order_number ?? row.orderNumber,
        statusCode: row.status_code ?? row.statusCode,
        paymentType: row.payment_type ?? row.paymentType,
        codAmount: row.cod_amount != null ? Number(row.cod_amount) : undefined,
        carrierServiceSlug: row.carrier_service_slug ?? row.carrierServiceSlug,
        labelUrl: row.label_url ?? row.labelUrl ?? null,
        isDelivered: row.is_delivered ?? row.isDelivered,
        isCanceled: row.is_canceled ?? row.isCanceled,
        issuingFees: row.issuing_fees ?? row.issuingFees,
        meta: row.meta,
    };
}

export function mapTracking(row: any, fallbackTrackingNumber = ''): BolesaTrackingSnapshot {
    const eventsRaw = Array.isArray(row?.events)
        ? row.events
        : Array.isArray(row?.tracking_records)
          ? row.tracking_records
          : [];
    return {
        trackingNumber: String(row?.tracking_number ?? row?.trackingNumber ?? fallbackTrackingNumber),
        statusCode: (row?.status_code ?? row?.statusCode ?? null) as string | null,
        isDelivered: Boolean(row?.is_delivered ?? row?.isDelivered),
        events: eventsRaw
            .map(mapTrackingEvent)
            .filter(
                (event: BolesaTrackingEvent) =>
                    Boolean(event.statusCode || event.carrierStatus || event.time),
            ),
    };
}

function mapTrackingEvent(row: any): BolesaTrackingEvent {
    return {
        statusCode: nullableString(row?.status_code ?? row?.statusCode ?? row?.bolesa_status_code),
        carrierStatus: nullableString(row?.carrier_status ?? row?.carrierStatus ?? row?.status),
        description: nullableString(row?.description ?? row?.details),
        location: nullableString(row?.location ?? row?.city),
        time: nullableString(row?.time ?? row?.date),
    };
}

function nullableString(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
}
