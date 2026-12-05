export interface AIProvider {
    id: 'local' | 'groq' | 'puter' | 'gemini' | 'huggingface' | 'mistral' | 'cohere';
    name: string;
    isReady: () => boolean;
    init: (progressCallback?: (data: Record<string, unknown>) => void) => Promise<void>;
    generate: (
        prompt: string,
        options?: GenerationOptions
    ) => Promise<string>;
    release?: () => Promise<void>;
}

export type AIProviderId = AIProvider['id'];

export interface GenerationOptions {
    maxTokens?: number;
    temperature?: number;
    systemInstruction?: string;
    responseFormat?: "json";
    signal?: AbortSignal;
}

export type AIErrorCode = "sdk" | "auth" | "popup" | "cancel" | "expired" | "quota" | "model" | "key" |
    "timeout" | "empty" | "truncated" | "format" | "validation" | "missing" | "network" | "refusal" |
    "changed" | "consent" | "localQuality" | "credits" | "plan" | "upstreamRate" | "account" |
    "parameters" | "unavailable" | "unknown";

export class AIError extends Error {
    constructor(readonly code: AIErrorCode, message: string = code, readonly diagnostic?: string) { super(message); }
}

export class DraftFormatError extends AIError {
    constructor(message = "La réponse du service est illisible. Vous pouvez réessayer.") { super("format", message); }
}

export function normalizeAIError(error: unknown, provider?: AIProviderId): AIError {
    if (error instanceof AIError) return error;
    const fields: string[] = [];
    let status: number | undefined;
    const visit = (value: unknown, depth: number) => {
        if (typeof value === "string" || typeof value === "number") fields.push(String(value).slice(0, 500));
        else if (depth && value && typeof value === "object") {
            const data = value as Record<string, unknown>;
            const http = data.status ?? data.statusCode;
            if (!status && (typeof http === "number" || typeof http === "string") && /^[45]\d\d$/.test(String(http))) status = Number(http);
            for (const key of ["name", "code", "status", "msg", "message", "error"]) visit(data[key], depth - 1);
        }
    };
    visit(error, 3);
    const details = fields.join(" ");
    const classified = (code: AIErrorCode, detail?: string) => new AIError(code, code, detail ?? (status ? "HTTP " + status : undefined));
    if (/popup_blocked/i.test(details)) return new AIError("popup");
    if (/auth_window_closed|AbortError|aborted/i.test(details)) return new AIError("cancel");
    if (/TimeoutError|timeout|timed.out|\b408\b/i.test(details)) return new AIError("timeout");
    if (/session.expired|token.expired|invalid_token|invalid_auth_token|auth_token_expired/i.test(details)) return new AIError("expired");
    if (/upstream_rate_limited/i.test(details)) return classified("upstreamRate", "upstream_rate_limited");
    if (/subscription_required|plan_required/i.test(details)) return classified("plan", "subscription_required");
    if (/insufficient_funds/i.test(details)) return classified("credits", "insufficient_funds");
    if (/account_restricted|account_suspended|verification_required|permission_denied/i.test(details) && provider === "puter") return classified("account");
    if (status === 402) return classified("plan");
    if (status === 429 || /too_many_requests|rate.limit|quota|resource_exhausted/i.test(details)) return classified("quota");
    if (/upstream_provider_unavailable/i.test(details) || status >= 500) return classified("unavailable");
    if (/model_not_found|model_unavailable|model_decommissioned|not_found|model.{0,50}(?:not found|not available|decommission)/i.test(details) || status === 404) return classified("model");
    if (/auth_required|not_authenticated|sign_in_required|unauthenticated|\b401\b/i.test(details)) return new AIError(provider === "puter" ? "auth" : "key");
    if (/api[_ ]?key/i.test(details)) return classified("key");
    if (status === 403 || /permission_denied/i.test(details)) return classified("account");
    if (/content_filter|safety|refusal|prohibited_content/i.test(details)) return new AIError("refusal");
    if (/failed to fetch|network|connexion.*impossible/i.test(details)) return new AIError("network");
    if (status === 400 || status === 422 || /invalid_request|bad_request|unsupported.parameter/i.test(details)) return classified("parameters");
    return classified("unknown");
}

export function generationSignal(signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(60000);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

