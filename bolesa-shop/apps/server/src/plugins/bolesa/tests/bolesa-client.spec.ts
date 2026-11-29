import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { Logger } from '@vendure/core';

import {
    BolesaApiError,
    BolesaClient,
    mapServiceOption,
    mapTracking,
} from '../services/bolesa-client.service';

function mockFetch(status: number, body: unknown) {
    return mock.fn(async () => ({
        ok: status >= 200 && status < 300,
        status,
        text: async () => JSON.stringify(body),
        headers: new Headers(),
    })) as unknown as typeof fetch;
}

describe('BolesaClient', () => {
    const auth = { apiBaseUrl: 'https://api.test/api/pcl/v1', token: 'test-token' };
    let originalFetch: typeof fetch;

    afterEach(() => {
        if (originalFetch) {
            globalThis.fetch = originalFetch;
        }
    });

    it('maps null, zero, and positive service prices without turning null into zero', () => {
        const missing = mapServiceOption({ slug: 'bosta', cc_price: null, cod_price: null });
        assert.equal(missing.ccPrice, 'null');
        assert.equal(missing.codPrice, 'null');
        assert.equal(missing.option.ccPrice, undefined);
        assert.equal(missing.option.codPrice, undefined);

        const free = mapServiceOption({ slug: 'bosta', cc_price: 0, cod_price: 0 });
        assert.equal(free.ccPrice, 'zero');
        assert.equal(free.option.ccPrice, 0);
        assert.equal(free.option.codPrice, 0);

        const priced = mapServiceOption({
            slug: 'jt_express_egy_dom_dry_std_dlv',
            cc_price: 77.61,
            cod_price: 77.61,
            carrier: { name: 'J&T Express', logo: 'https://cdn.example/jt.png' },
            labels: { en: 'J&T Express Egypt Standard' },
            price: { fee_breakdown: { components: [{ code: 'shipping_fees', amount: 64.78 }] } },
        });
        assert.equal(priced.ccPrice, 'positive');
        assert.equal(priced.option.ccPrice, 77.61);
        assert.equal(priced.option.carrierName, 'J&T Express');
        assert.equal(priced.option.logoUrl, 'https://cdn.example/jt.png');
        assert.equal((priced.option as any).fee_breakdown, undefined);
        assert.equal(priced.option.currencyCode, undefined);
    });

    it('observeServiceOptions reports HTTP 200 and raw null prices', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(200, {
            success: true,
            data: { services: [{ slug: 'bosta', cc_price: null, cod_price: null }] },
        });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        const observed = await client.observeServiceOptions(auth, { payment_type: 'cc' });
        assert.equal(observed.httpStatus, 200);
        assert.equal(observed.rawPrices[0].ccPrice, 'null');
        assert.equal(observed.rawPrices[0].codPrice, 'null');
        assert.equal(observed.services[0].ccPrice, undefined);
    });

    it('logs the services/options request body and not the token', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(200, { success: true, data: { services: [] } });
        const lines: string[] = [];
        const original = Logger.info;
        Logger.info = ((message: string) => {
            lines.push(message);
        }) as typeof Logger.info;
        try {
            const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
            await client.observeServiceOptions(auth, { payment_type: 'cc', weight: 1 });
        } finally {
            Logger.info = original;
        }
        assert.ok(lines.some(line => line.includes('POST /services/options') && line.includes('"payment_type":"cc"')));
        assert.equal(lines.some(line => line.includes('test-token')), false);
    });

    it('records the services/options request and response for NestLens without the token', async () => {
        originalFetch = globalThis.fetch;
        const responseBody = {
            success: true,
            data: { services: [{ slug: 'bosta', cc_price: 12.5, cod_price: null }] },
        };
        globalThis.fetch = mockFetch(200, responseBody);
        const entries: Array<{ type: string; payload: Record<string, unknown> }> = [];
        const collector = {
            collect(type: string, payload: Record<string, unknown>) {
                entries.push({ type, payload });
            },
        };
        const client = new BolesaClient(
            { apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' },
            collector as never,
        );
        await client.observeServiceOptions(auth, { payment_type: 'cc', weight: 1 });
        await client.me(auth);

        assert.equal(entries.length, 2);
        assert.equal(entries[0].type, 'http-client');
        assert.equal(entries[0].payload.method, 'POST');
        assert.equal(entries[0].payload.url, 'https://api.test/api/pcl/v1/services/options');
        assert.equal(entries[1].payload.url, 'https://api.test/api/pcl/v1/me');
        assert.deepEqual(entries[0].payload.requestBody, { payment_type: 'cc', weight: 1 });
        assert.equal(entries[0].payload.statusCode, 200);
        assert.deepEqual(entries[0].payload.responseBody, responseBody);
        assert.equal(JSON.stringify(entries).includes('test-token'), false);
    });

    it('records the AWB create request and the carrier rejection for NestLens', async () => {
        originalFetch = globalThis.fetch;
        const responseBody = {
            success: false,
            code: 'carrier_rejected',
            message: 'The carrier rejected the shipment.',
            errors: ['Order number is too long!'],
        };
        globalThis.fetch = mockFetch(422, responseBody);
        const entries: Array<{ type: string; payload: Record<string, unknown> }> = [];
        const client = new BolesaClient(
            { apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' },
            { collect: (type: string, payload: Record<string, unknown>) => entries.push({ type, payload }) } as never,
        );
        await assert.rejects(() => client.createAwb(
            auth,
            {
                orderNumber: 'F8CE35EUZTDCWBRB',
                carrierServiceSlug: 'speedaf_eg_dom_dry_std_dlv',
                shipmentType: 'domestic',
                shipmentOperation: 'ship',
                shipmentCategory: 'dry',
                paymentType: 'cc',
                weightKg: 3,
                shipper: { name: 'A', phone: '1', country_code: 'EG', resolution_hash: 'h1', address_line: 'x' },
                consignee: { name: 'B', phone: '2', country_code: 'EG', resolution_hash: 'h2', address_line: 'y' },
            },
            'bolesa-f2-c2-a3',
        ));
        assert.equal(entries.length, 1);
        assert.equal(entries[0].payload.method, 'POST');
        assert.equal(entries[0].payload.path, '/awbs');
        assert.equal((entries[0].payload.requestBody as { order_number?: string }).order_number, 'F8CE35EUZTDCWBRB');
        assert.equal(entries[0].payload.statusCode, 422);
        assert.deepEqual(entries[0].payload.responseBody, responseBody);
        assert.deepEqual(entries[0].payload.requestHeaders, { 'Idempotency-Key': 'bolesa-f2-c2-a3' });
        assert.equal(JSON.stringify(entries[0].payload).includes('test-token'), false);
    });

    it('records a GET lookup query in NestLens instead of an empty body', async () => {
        originalFetch = globalThis.fetch;
        const responseBody = { success: true, data: [] };
        globalThis.fetch = mockFetch(200, responseBody);
        const entries: Array<{ type: string; payload: Record<string, unknown> }> = [];
        const client = new BolesaClient(
            { apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' },
            { collect: (type: string, payload: Record<string, unknown>) => entries.push({ type, payload }) } as never,
        );
        await client.findAwbsByMeta(auth, 'vendure_shipment_key', 'bolesa-f2-c2');
        assert.equal(entries.length, 1);
        assert.equal(entries[0].payload.method, 'GET');
        assert.equal(entries[0].payload.path, '/awbs?meta[vendure_shipment_key]=bolesa-f2-c2');
        assert.deepEqual(entries[0].payload.requestBody, {
            'meta[vendure_shipment_key]': 'bolesa-f2-c2',
        });
        assert.deepEqual(entries[0].payload.responseBody, responseBody);
    });

    it('keeps the carrier refusal and the request on the error for the shipment row', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(422, {
            success: false,
            code: 'carrier_rejected',
            message: 'The carrier rejected the shipment.',
            errors: { order_number: ['Order number is too long!'] },
        });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        await assert.rejects(
            () => client.createAwb(
                auth,
                {
                    orderNumber: 'F8CE35EUZTDCWBRB',
                    carrierServiceSlug: 'speedaf_eg_dom_dry_std_dlv',
                    shipmentType: 'domestic',
                    shipmentOperation: 'ship',
                    shipmentCategory: 'dry',
                    paymentType: 'cc',
                    weightKg: 3,
                    shipper: { name: 'A', phone: '1', country_code: 'EG', resolution_hash: 'h1', address_line: 'x' },
                    consignee: { name: 'B', phone: '2', country_code: 'EG', resolution_hash: 'h2', address_line: 'y' },
                    meta: {},
                },
                'bolesa-f2-c2-a3',
            ),
            (err: unknown) => {
                assert.ok(err instanceof BolesaApiError);
                assert.match(err.detail(), /order_number: Order number is too long!/);
                assert.equal(err.exchange?.request.method, 'POST');
                assert.equal(err.exchange?.request.path, '/awbs');
                assert.equal(
                    (err.exchange?.request.body as { order_number?: string }).order_number,
                    'F8CE35EUZTDCWBRB',
                );
                assert.equal(err.exchange?.response.status, 422);
                assert.equal(JSON.stringify(err.exchange).includes('test-token'), false);
                return true;
            },
        );
    });

    it('service options HTTP 500 throws and does not yield a zero price', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(500, { success: false, message: 'Bolesa API error 500' });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        await assert.rejects(
            () => client.serviceOptions(auth, { payment_type: 'cc' }),
            (err: unknown) => {
                assert.ok(err instanceof BolesaApiError);
                assert.equal(err.status, 500);
                assert.equal((err as any).price, undefined);
                return true;
            },
        );
    });

    it('maps successful service options', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(200, {
            success: true,
            data: {
                services: [
                    {
                        slug: 'aramex-dom',
                        carrier: { name: 'Aramex' },
                        cc_price: 45.5,
                        cod_price: 50,
                        cod_collection_fee: 5,
                        price: { currency: 'SAR', value: 45.5 },
                    },
                ],
            },
        });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        const services = await client.serviceOptions(auth, { payment_type: 'cc' });
        assert.equal(services.length, 1);
        assert.equal(services[0].slug, 'aramex-dom');
        assert.equal(services[0].ccPrice, 45.5);
        assert.equal(services[0].codCollectionFee, 5);
        assert.equal(services[0].currencyCode, 'SAR');
    });

    it('maps AWB list when Partner returns a bare data array', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(200, {
            success: true,
            data: [{ tracking_number: 'TN-1', status_code: 'READY FOR SHIPMENT' }],
        });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        const awbs = await client.findAwbsByMeta(auth, 'vendure_shipment_key', 'k1');
        assert.equal(awbs.length, 1);
        assert.equal(awbs[0].trackingNumber, 'TN-1');
    });

    it('maps Partner geo cities that expose name_en / resolution_hash', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(200, {
            success: true,
            data: {
                cities: [
                    {
                        id: 33874,
                        name_en: 'ElHay 06 (Nasr City)',
                        name_ar: 'الحى السادس',
                        ancestors_label_en: 'ElHay 06 (Nasr City), Nasr City, Cairo',
                        resolution_hash: '4c2279956e07a68e2eacaeb97382d3e5',
                    },
                ],
            },
        });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        const cities = await client.searchCities(auth, 'Nasr');
        assert.equal(cities.length, 1);
        assert.equal(cities[0].name, 'ElHay 06 (Nasr City)');
        assert.equal(cities[0].resolutionHash, '4c2279956e07a68e2eacaeb97382d3e5');
    });

    it('throws typed error on 422 definite failure', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(422, {
            success: false,
            code: 'carrier_rejected',
            message: 'Address invalid',
        });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        await assert.rejects(
            () => client.createAwb(
                auth,
                {
                    orderNumber: 'T1',
                    carrierServiceSlug: 'x',
                    shipmentType: 'domestic',
                    shipmentOperation: 'ship',
                    shipmentCategory: 'dry',
                    paymentType: 'cc',
                    weightKg: 1,
                    shipper: {
                        name: 'A',
                        phone: '1',
                        country_code: 'EG',
                        resolution_hash: 'h1',
                        address_line: 'x',
                    },
                    consignee: {
                        name: 'B',
                        phone: '2',
                        country_code: 'EG',
                        resolution_hash: 'h2',
                        address_line: 'y',
                    },
                    meta: { vendure_shipment_key: 'f1' },
                },
                'f1-a1',
            ),
            (err: unknown) => {
                assert.ok(err instanceof BolesaApiError);
                assert.equal(err.code, 'carrier_rejected');
                assert.equal(err.status, 422);
                assert.equal(err.isDefiniteFailure, true);
                assert.equal(err.isRetryable, false);
                return true;
            },
        );
    });

    it('marks 409 and 5xx as retryable', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(409, {
            success: false,
            code: 'idempotency_in_progress',
            message: 'in progress',
        });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        try {
            await client.getAwb(auth, 'TN1');
            assert.fail('expected throw');
        } catch (e: any) {
            assert.ok(e instanceof BolesaApiError);
            assert.equal(e.isRetryable, true);
            assert.equal(e.isDefiniteFailure, false);
        }
    });

    it('returns queued status on 202', async () => {
        originalFetch = globalThis.fetch;
        globalThis.fetch = mockFetch(202, {
            success: true,
            data: { status: 'queued', correlation_id: 'c-1' },
        });
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        const result = await client.createAwb(
            auth,
            {
                orderNumber: 'T1',
                carrierServiceSlug: 'x',
                shipmentType: 'domestic',
                shipmentOperation: 'ship',
                shipmentCategory: 'dry',
                paymentType: 'cc',
                weightKg: 1,
                shipper: {
                    name: 'A',
                    phone: '1',
                    country_code: 'EG',
                    resolution_hash: 'h1',
                    address_line: 'x',
                },
                consignee: {
                    name: 'B',
                    phone: '2',
                    country_code: 'EG',
                    resolution_hash: 'h2',
                    address_line: 'y',
                },
                meta: { vendure_shipment_key: 'f1' },
            },
            'f1-a1',
        );
        assert.equal(result.status, 'queued');
        assert.equal(result.correlationId, 'c-1');
    });

    it('sends Idempotency-Key and XP-Api-Token headers', async () => {
        originalFetch = globalThis.fetch;
        let seenHeaders: Record<string, string> = {};
        globalThis.fetch = mock.fn(async (_url: string, init?: RequestInit) => {
            seenHeaders = init?.headers as Record<string, string>;
            return {
                ok: true,
                status: 201,
                text: async () =>
                    JSON.stringify({
                        success: true,
                        data: { awbs: [{ tracking_number: 'TN999', status_code: 'READY FOR SHIPMENT' }] },
                    }),
                headers: new Headers(),
            };
        }) as unknown as typeof fetch;

        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        const result = await client.createAwb(
            auth,
            {
                orderNumber: 'T1',
                carrierServiceSlug: 'x',
                shipmentType: 'domestic',
                shipmentOperation: 'ship',
                shipmentCategory: 'dry',
                paymentType: 'cod',
                codAmount: 150.5,
                weightKg: 1,
                shipper: {
                    name: 'A',
                    phone: '1',
                    country_code: 'EG',
                    resolution_hash: 'h1',
                    address_line: 'x',
                },
                consignee: {
                    name: 'B',
                    phone: '2',
                    country_code: 'EG',
                    resolution_hash: 'h2',
                    address_line: 'y',
                },
                meta: { vendure_shipment_key: 'f42' },
            },
            'f42-a1',
        );
        assert.equal(result.awbs[0].trackingNumber, 'TN999');
        assert.equal(seenHeaders['XP-Api-Token'], 'test-token');
        assert.equal(seenHeaders['Idempotency-Key'], 'f42-a1');
    });

    it('sends allow_open on AWB create and lists account services without using their prices', async () => {
        originalFetch = globalThis.fetch;
        const bodies: unknown[] = [];
        globalThis.fetch = mock.fn(async (url: string, init?: RequestInit) => {
            if (init?.body) {
                bodies.push(JSON.parse(String(init.body)));
            }
            const list = String(url).endsWith('/services');
            return {
                ok: true,
                status: 200,
                text: async () =>
                    JSON.stringify(
                        list
                            ? {
                                  success: true,
                                  data: {
                                      services: [
                                          {
                                              slug: 'bosta_egy_dom_dry_std_dlv',
                                              labels: { en: 'Bosta' },
                                              cc_price: null,
                                              cod_price: null,
                                          },
                                      ],
                                  },
                              }
                            : { success: true, data: { awbs: [{ tracking_number: 'TN1' }] } },
                    ),
                headers: new Headers(),
            };
        }) as unknown as typeof fetch;
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        const listed = await client.listAccountServices(auth);
        assert.deepEqual(listed, [{ slug: 'bosta_egy_dom_dry_std_dlv', name: 'Bosta', logoUrl: undefined }]);
        await client.createAwb(
            auth,
            {
                orderNumber: 'T1',
                carrierServiceSlug: 'bosta_egy_dom_dry_std_dlv',
                shipmentType: 'domestic',
                shipmentOperation: 'ship',
                shipmentCategory: 'dry',
                paymentType: 'cc',
                weightKg: 1,
                allowOpen: true,
                shipper: {
                    name: 'A',
                    phone: '1',
                    country_code: 'EG',
                    resolution_hash: 'h1',
                    address_line: 'x',
                },
                consignee: {
                    name: 'B',
                    phone: '2',
                    country_code: 'EG',
                    resolution_hash: 'h2',
                    address_line: 'y',
                },
                meta: { vendure_shipment_key: 'f1' },
            },
            'f1-a1',
        );
        assert.equal((bodies[0] as any).allow_open, true);
        assert.equal((bodies[0] as any).cod_amount, undefined);
    });

    it('maps Partner tracking payload and refreshes with ?refresh=true', async () => {
        const mapped = mapTracking(
            {
                tracking_number: '55013430883',
                status_code: 'READY FOR SHIPMENT',
                is_delivered: false,
                events: [
                    {
                        status_code: 'READY FOR SHIPMENT',
                        carrier_status: 'Created',
                        description: 'AWB created',
                        location: 'Cairo',
                        time: '2026-11-29 10:00:00',
                    },
                ],
            },
            'fallback',
        );
        assert.equal(mapped.trackingNumber, '55013430883');
        assert.equal(mapped.statusCode, 'READY FOR SHIPMENT');
        assert.equal(mapped.isDelivered, false);
        assert.equal(mapped.events[0]?.location, 'Cairo');

        originalFetch = globalThis.fetch;
        const fetchMock = mock.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            assert.match(url, /\/awbs\/55013430883\/tracking\?refresh=true$/);
            return {
                ok: true,
                status: 200,
                text: async () =>
                    JSON.stringify({
                        success: true,
                        data: {
                            tracking_number: '55013430883',
                            status_code: 'IN TRANSIT',
                            is_delivered: false,
                            events: [
                                {
                                    status_code: 'IN TRANSIT',
                                    carrier_status: 'Departed',
                                    time: '2026-11-29 11:00:00',
                                },
                            ],
                        },
                    }),
                headers: new Headers(),
            };
        }) as unknown as typeof fetch;
        globalThis.fetch = fetchMock;
        const client = new BolesaClient({ apiBaseUrl: auth.apiBaseUrl, encryptionSecret: 'x' });
        const tracking = await client.getTracking(auth, '55013430883', true);
        assert.equal(tracking.statusCode, 'IN TRANSIT');
        assert.equal(tracking.events[0]?.carrierStatus, 'Departed');
    });
});
