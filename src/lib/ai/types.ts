export type ModelStatus = "stable" | "experimental" | "legacy";
export type TaskComplexity = "simple" | "complex" | "structured";

export interface ModelReasoningSpec {
    param: "thinkingLevel" | "thinkingBudget" | "reasoning_effort" | "reasoning_format";
    supportedLevels?: readonly string[];
    defaultLevel?: string;
    simpleLevel?: string;
    complexLevel?: string;
    disableValue?: string | number;
    supportsHiddenFormat?: boolean;
    supportsIncludeReasoningFalse?: boolean;
}

export interface ModelCapability {
    id: string;
    provider: AIProviderId;
    label: string;
    status: ModelStatus;
    freeTierEligible: boolean;
    available?: boolean;
    supportsText: boolean;
    supportsJson: boolean;
    reasoning?: ModelReasoningSpec;
    priority: Record<TaskComplexity, number>;
    maxOutputTokens: number;
    lastVerifiedAt: string;
    upstreamProvider?: string;
}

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
    getDraftModel?: () => string | undefined;
    getFallbackUsed?: () => boolean;
    getWasTruncated?: () => boolean;
}

export type AIProviderId = AIProvider['id'];

export interface GenerationOptions {
    maxTokens?: number;
    temperature?: number;
    systemInstruction?: string;
    responseFormat?: "json";
    signal?: AbortSignal;
    taskComplexity?: TaskComplexity;
    puterReasoningEffort?: "none";
    puterTask?: "editorAdvice";
}

export interface AIExecutionInfo {
    provider: AIProviderId;
    model?: string;
    fallbackUsed?: boolean;
    truncated?: boolean;
    fromProvider?: AIProviderId;
    fromModel?: string;
}

export type AIErrorCode = "sdk" | "auth" | "popup" | "cancel" | "expired" | "quota" | "model" | "key" |
    "timeout" | "empty" | "truncated" | "format" | "validation" | "missing" | "network" | "refusal" |
    "changed" | "consent" | "localQuality" | "credits" | "plan" | "upstreamRate" | "account" |
    "parameters" | "unavailable" | "unknown";

export class AIError extends Error {
    constructor(
        readonly code: AIErrorCode,
        message: string = code,
        readonly diagnostic?: string,
        readonly retryAfterMs?: number,
    ) {
        super(message);
    }
}

export class DraftFormatError extends AIError {
    constructor(message = "La réponse du service est illisible. Vous pouvez réessayer.") { super("format", message); }
}

export function sanitizeAIDiagnostic(text: string): string {
    return text
        .replace(/\b(?:gsk|hf|sk|pk)_[A-Za-z0-9_-]{8,}\b/g, "[clé masquée]")
        .replace(/\bAIza[A-Za-z0-9_-]{12,}\b/g, "[clé masquée]")
        .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi, "Bearer [masqué]")
        .replace(/([?&]key=)[^&\s]+/gi, "$1[masqué]")
        .trim();
}

export function parseRetryAfterMs(headerValue: string | null | undefined): number | undefined {
    if (!headerValue) return undefined;
    const trimmed = headerValue.trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
        const seconds = Number(trimmed);
        if (Number.isFinite(seconds) && seconds >= 0) return Math.min(60000, Math.round(seconds * 1000));
    }
    const timestamp = Date.parse(trimmed);
    if (Number.isFinite(timestamp)) {
        const delta = timestamp - Date.now();
        if (delta > 0) return Math.min(60000, delta);
    }
    return undefined;
}

export function normalizeAIError(error: unknown, provider?: AIProviderId): AIError {
    if (error instanceof AIError) return error;
    const fields: string[] = [];
    let status: number | undefined;
    let retryAfterMs: number | undefined;
    let messageDetail: string | undefined;
    const visit = (value: unknown, depth: number) => {
        if (typeof value === "string" || typeof value === "number") {
            const safe = sanitizeAIDiagnostic(String(value).slice(0, 500));
            fields.push(safe);
        } else if (depth && value && typeof value === "object") {
            const data = value as Record<string, unknown>;
            const http = data.status ?? data.statusCode;
            if (!status && (typeof http === "number" || typeof http === "string") && /^[45]\d\d$/.test(String(http))) status = Number(http);
            if (!retryAfterMs && typeof data.retryAfterMs === "number" && Number.isFinite(data.retryAfterMs)) {
                retryAfterMs = data.retryAfterMs;
            }
            if (!messageDetail && typeof data.message === "string" && data.message.trim()) {
                messageDetail = sanitizeAIDiagnostic(data.message.trim()).slice(0, 140);
            }
            for (const key of ["name", "code", "status", "msg", "message", "error"]) visit(data[key], depth - 1);
        }
    };
    visit(error, 3);
    const details = fields.join(" ");
    const defaultDiag = status ? "HTTP " + status : undefined;
    const richDiag = status && messageDetail && !messageDetail.toLowerCase().includes("données techniques")
        ? `HTTP ${status} · ${messageDetail}`
        : defaultDiag;
    const classified = (code: AIErrorCode, detail?: string) => new AIError(code, code, detail ?? defaultDiag, retryAfterMs);
    if (/popup_blocked/i.test(details)) return new AIError("popup");
    if (/auth_window_closed|AbortError|aborted/i.test(details)) return new AIError("cancel");
    if (/TimeoutError|timeout|timed.out|\b408\b/i.test(details)) return new AIError("timeout", "timeout", defaultDiag);
    if (/session.expired|token.expired|invalid_token|invalid_auth_token|auth_token_expired/i.test(details)) return new AIError("expired");
    if (/upstream_rate_limited/i.test(details)) return classified("upstreamRate", "upstream_rate_limited");
    if (/subscription_required|plan_required/i.test(details)) return classified("plan", "subscription_required");
    if (/insufficient_funds/i.test(details)) return classified("credits", "insufficient_funds");
    if (/account_restricted|account_suspended|verification_required|permission_denied/i.test(details) && provider === "puter") return classified("account");
    if (status === 402) return classified("plan");
    if (status === 429 || /too_many_requests|rate.limit|quota|resource_exhausted/i.test(details)) return classified("quota", defaultDiag);
    if (/upstream_provider_unavailable/i.test(details) || (status !== undefined && status >= 500)) return classified("unavailable", defaultDiag);
    if (/model_not_found|model_unavailable|model_decommissioned|not_found|model.{0,50}(?:not found|not available|decommission)/i.test(details) || status === 404) {
        return classified("model", richDiag ?? defaultDiag);
    }
    if (/auth_required|not_authenticated|sign_in_required|unauthenticated|\b401\b/i.test(details)) return new AIError(provider === "puter" ? "auth" : "key");
    if (/api[_ ]?key/i.test(details)) return classified("key");
    if (status === 403 || /permission_denied/i.test(details)) return classified("account");
    if (/content_filter|safety|refusal|prohibited_content/i.test(details)) return new AIError("refusal");
    if (/failed to fetch|network|connexion.*impossible/i.test(details)) return new AIError("network");
    if (status === 400 || status === 422 || /invalid_request|bad_request|unsupported.parameter/i.test(details)) {
        return classified("parameters", defaultDiag);
    }
    return classified("unknown", richDiag);
}

export function generationSignal(signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(60000);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
