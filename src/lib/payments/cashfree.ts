import crypto from 'crypto';

export interface CreateOrderParams {
  orderId: string;
  orderAmount: number;
  orderCurrency?: string;
  customerDetails: {
    customerId: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
  };
  orderMeta?: {
    returnUrl?: string;
    notifyUrl?: string;
  };
  orderNote?: string;
}

export interface CashfreeOrderResponse {
  cfOrderId: string;
  orderId: string;
  paymentSessionId: string;
  orderStatus: string;
  orderAmount: number;
}

export class CashfreeConfigError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'CashfreeConfigError';
    this.code = code;
  }
}

export class CashfreeGatewayError extends Error {
  readonly code: 'CASHFREE_TIMEOUT' | 'CASHFREE_API_ERROR' | 'CASHFREE_INVALID_RESPONSE';
  readonly statusCode?: number;

  constructor(
    code: 'CASHFREE_TIMEOUT' | 'CASHFREE_API_ERROR' | 'CASHFREE_INVALID_RESPONSE',
    message: string,
    statusCode?: number
  ) {
    super(message);
    this.name = 'CashfreeGatewayError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

const DEFAULT_CASHFREE_TIMEOUT_MS = 10_000;

export class CashfreeService {
  private static get appId(): string | null {
    const val = (process.env.CASHFREE_APP_ID || '').trim();
    return val || null;
  }

  private static get secretKey(): string | null {
    const val = (process.env.CASHFREE_SECRET_KEY || '').trim();
    return val || null;
  }

  private static get apiVersion(): string {
    return (process.env.CASHFREE_API_VERSION || '2023-08-01').trim();
  }

  private static get baseUrl(): string {
    return (process.env.CASHFREE_BASE_URL || 'https://sandbox.cashfree.com/pg').trim();
  }

  private static get requestTimeoutMs(): number {
    const raw = Number(process.env.CASHFREE_TIMEOUT_MS || DEFAULT_CASHFREE_TIMEOUT_MS);
    if (!Number.isFinite(raw) || raw < 100 || raw > 60_000) {
      return DEFAULT_CASHFREE_TIMEOUT_MS;
    }
    return Math.trunc(raw);
  }

  private static async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number = this.requestTimeoutMs
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new CashfreeGatewayError(
          'CASHFREE_TIMEOUT',
          'Cashfree payment gateway request timed out.'
        );
      }
      throw new CashfreeGatewayError(
        'CASHFREE_API_ERROR',
        'Cashfree payment gateway request failed.'
      );
    } finally {
      clearTimeout(timer);
    }
  }

  static isWebhookConfigured(): boolean {
    return Boolean(this.secretKey);
  }

  static isApiConfigured(): boolean {
    return Boolean(this.appId && this.secretKey);
  }

  /**
   * Mock order creation is strictly limited to non-production test/dev runs with an
   * explicit opt-in flag (`CASHFREE_ALLOW_DEV_MOCK=true`), and NEVER activates in production
   * or silently due to missing credentials. `getOrderStatus` never returns mock `PAID`.
   */
  private static isExplicitMockCreateAllowed(): boolean {
    if (process.env.NODE_ENV === 'production') {
      return false;
    }
    return process.env.NODE_ENV === 'test' && process.env.CASHFREE_ALLOW_DEV_MOCK === 'true';
  }

  /**
   * Cryptographically verify Cashfree Webhook signature using HMAC-SHA256.
   * Specification: Base64(HMAC-SHA256(timestamp + rawBody, secretKey)).
   * Fails closed if CASHFREE_SECRET_KEY is not configured.
   */
  static verifyWebhookSignature(
    rawBody: string,
    signature: string | null,
    timestamp: string | null
  ): boolean {
    const secret = this.secretKey;
    if (!secret || !signature || !timestamp) {
      return false;
    }

    try {
      const dataToSign = `${timestamp}${rawBody}`;
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(dataToSign)
        .digest('base64');

      // Use timingSafeEqual to prevent timing attacks
      const signatureBuffer = Buffer.from(signature, 'utf8');
      const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

      if (signatureBuffer.length !== expectedBuffer.length) {
        return false;
      }

      return crypto.timingSafeEqual(signatureBuffer, expectedBuffer);
    } catch {
      console.error('Cashfree webhook signature verification failed.');
      return false;
    }
  }

  /**
   * Helper to generate a valid test webhook signature in NODE_ENV === "test".
   * Never uses any hardcoded fallback secret.
   */
  static generateTestWebhookSignature(
    rawBody: string,
    timestamp: string,
    overrideSecret?: string
  ): string {
    if (process.env.NODE_ENV !== 'test') {
      throw new CashfreeConfigError(
        'FORBIDDEN_OUTSIDE_TEST',
        'Test webhook signature generation is restricted to NODE_ENV === "test".'
      );
    }
    const secret = (overrideSecret ?? this.secretKey ?? '').trim();
    if (!secret) {
      throw new CashfreeConfigError(
        'MISSING_CASHFREE_SECRET',
        'CASHFREE_SECRET_KEY is required to sign test webhooks.'
      );
    }
    return crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}${rawBody}`)
      .digest('base64');
  }

  /**
   * Create an order on Cashfree PG.
   * Fails closed if Cashfree credentials are missing (unless explicit test mock is enabled).
   * Validates provider response identity, session token, amount (in paise), and INR currency.
   */
  static async createOrder(params: CreateOrderParams): Promise<CashfreeOrderResponse> {
    const requestedCurrency = (params.orderCurrency || 'INR').trim().toUpperCase();
    if (requestedCurrency !== 'INR') {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Only INR currency is supported for Cashfree orders.'
      );
    }

    const normalizedAmount = Math.round(Number(params.orderAmount) * 100) / 100;
    const expectedPaise = Math.round(normalizedAmount * 100);
    if (!Number.isFinite(normalizedAmount) || expectedPaise <= 0) {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Cashfree order amount must be a positive INR amount.'
      );
    }

    if (this.isExplicitMockCreateAllowed()) {
      const cfOrderId = `CF_SANDBOX_${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
      const paymentSessionId = `session_${crypto.randomBytes(16).toString('hex')}`;

      return {
        cfOrderId,
        orderId: params.orderId,
        paymentSessionId,
        orderStatus: 'ACTIVE',
        orderAmount: normalizedAmount,
      };
    }

    const appId = this.appId;
    const secretKey = this.secretKey;
    if (!appId || !secretKey) {
      throw new CashfreeConfigError(
        'MISSING_CASHFREE_CREDENTIALS',
        'Cashfree API credentials are not configured.'
      );
    }

    // Live / Real Sandbox API call
    const payload = {
      order_id: params.orderId,
      order_amount: normalizedAmount,
      order_currency: 'INR',
      customer_details: {
        customer_id: params.customerDetails.customerId,
        customer_name: params.customerDetails.customerName,
        customer_email: params.customerDetails.customerEmail,
        customer_phone: params.customerDetails.customerPhone,
      },
      order_meta: {
        return_url: params.orderMeta?.returnUrl,
        notify_url: params.orderMeta?.notifyUrl,
      },
      order_note: params.orderNote,
    };

    const res = await this.fetchWithTimeout(`${this.baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': this.apiVersion,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new CashfreeGatewayError(
        'CASHFREE_API_ERROR',
        `Cashfree order creation failed (${res.status}).`,
        res.status
      );
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Cashfree returned a malformed JSON response.'
      );
    }

    if (!data || typeof data !== 'object') {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Cashfree returned an invalid order payload.'
      );
    }

    const cfOrderId = typeof data.cf_order_id === 'string' ? data.cf_order_id.trim() : '';
    const returnedOrderId = typeof data.order_id === 'string' ? data.order_id.trim() : '';
    const paymentSessionId =
      typeof data.payment_session_id === 'string' ? data.payment_session_id.trim() : '';
    const returnedAmount = Number(data.order_amount);
    const returnedPaise = Math.round(returnedAmount * 100);
    const returnedCurrency =
      data.order_currency !== undefined && data.order_currency !== null
        ? String(data.order_currency).trim().toUpperCase()
        : 'INR';

    if (!cfOrderId) {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Cashfree response missing valid cf_order_id.'
      );
    }
    if (!returnedOrderId || returnedOrderId !== params.orderId) {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Cashfree response order_id mismatch.'
      );
    }
    if (!paymentSessionId) {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Cashfree response missing valid payment_session_id.'
      );
    }
    if (!Number.isFinite(returnedAmount) || returnedPaise !== expectedPaise) {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Cashfree response order_amount mismatch.'
      );
    }
    if (returnedCurrency !== 'INR') {
      throw new CashfreeGatewayError(
        'CASHFREE_INVALID_RESPONSE',
        'Cashfree response order_currency mismatch.'
      );
    }

    const orderStatus =
      typeof data.order_status === 'string' && data.order_status.trim()
        ? data.order_status.trim()
        : 'ACTIVE';

    return {
      cfOrderId,
      orderId: returnedOrderId,
      paymentSessionId,
      orderStatus,
      orderAmount: normalizedAmount,
    };
  }

  /**
   * Query authoritative order status from Cashfree PG.
   * Never returns simulated/mock PAID status; fails closed when credentials are missing.
   */
  static async getOrderStatus(orderId: string): Promise<any> {
    const appId = this.appId;
    const secretKey = this.secretKey;
    if (!appId || !secretKey) {
      throw new CashfreeConfigError(
        'MISSING_CASHFREE_CREDENTIALS',
        'Cashfree API credentials are not configured.'
      );
    }

    const res = await this.fetchWithTimeout(`${this.baseUrl}/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      headers: {
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': this.apiVersion,
      },
    });

    if (!res.ok) {
      throw new CashfreeGatewayError(
        'CASHFREE_API_ERROR',
        `Failed to query Cashfree order (${res.status}).`,
        res.status
      );
    }

    return await res.json();
  }
}
