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
    "changed" | "consent" | "localQuality" | "unknown";

export class AIError extends Error {
    constructor(readonly code: AIErrorCode, message: string = code) { super(message); }
}

export class DraftFormatError extends AIError {
    constructor(message = "La réponse du service est illisible. Vous pouvez réessayer.") { super("format", message); }
}

export function normalizeAIError(error: unknown, provider?: AIProviderId): AIError {
    if (error instanceof AIError) return error;
    const fields: string[] = [];
    const visit = (value: unknown, depth: number) => {
        if (typeof value === "string" || typeof value === "number") fields.push(String(value).slice(0, 500));
        else if (depth && value && typeof value === "object") {
            const data = value as Record<string, unknown>;
            for (const key of ["name", "code", "status", "msg", "message", "error"]) visit(data[key], depth - 1);
        }
    };
    visit(error, 3);
    const details = fields.join(" ");
    if (/popup_blocked/i.test(details)) return new AIError("popup");
    if (/auth_window_closed|AbortError|aborted/i.test(details)) return new AIError("cancel");
    if (/TimeoutError|timeout|timed.out|\b408\b/i.test(details)) return new AIError("timeout");
    if (/session.expired|token.expired|invalid_token|invalid_auth_token|auth_token_expired/i.test(details)) return new AIError("expired");
    if (/insufficient_funds|too_many_requests|rate.limit|quota|resource_exhausted|\b(?:402|429)\b/i.test(details)) return new AIError("quota");
    if (/model_not_found|model_unavailable|model_decommissioned|\b404\b|model.{0,50}(?:not found|not available|decommission)/i.test(details)) return new AIError("model");
    if (/auth_required|not_authenticated|sign_in_required|unauthenticated|\b401\b/i.test(details)) return new AIError(provider === "puter" ? "auth" : "key");
    if (/api[_ ]?key|permission_denied|\b403\b/i.test(details)) return new AIError(provider === "puter" ? "auth" : "key");
    if (/content_filter|safety|refusal|prohibited_content/i.test(details)) return new AIError("refusal");
    if (/failed to fetch|network|connexion.*impossible/i.test(details)) return new AIError("network");
    return new AIError("unknown");
}

export function generationSignal(signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(60000);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

