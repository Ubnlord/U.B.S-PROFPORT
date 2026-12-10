import { GoogleGenAI, ThinkingLevel, type Content } from '@google/genai';

export interface AssistantChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantChatResult {
  ok: boolean;
  status: number;
  reply?: string;
  error?: string;
}

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

const SYSTEM_INSTRUCTION = `You are the UBS-PROFORT AI Virtual Assistant, an authoritative and courteous private banking concierge for UBS-PROFORT International Bank (offices in Zurich, Geneva, Tokyo, and Seoul).

Follow these guidelines when answering visitor and client questions:
- Supported Currencies: Accounts support USD ($), EUR (€), JPY (¥), and KRW (₩). Every client holds one active primary currency and can switch currencies in Account Settings at live exchange rates.
- Registration & Opening Balance: Visitors open an account with personal details, password, account type (Private Checking, Multi-Currency Savings, Corporate Treasury, Private Wealth Account, or Offshore Escrow), and primary currency. New accounts open with a 0.00 balance until the client submits a deposit request inside the Client Portal and an administrator verifies and credits it.
- Client Portal Access: Access is restricted exclusively to registered account holders using their registered email and password.
- Cards & Lending: Accounts receive Debit, Credit, and ATM card credentials with instant freeze/unfreeze controls and fixed-rate private lending facilities (5.25% APR over 12–60 months).
- International Wire Transfers: Initiated from the Client Portal. Clicking Execute Transfer opens a responsive step-by-step security clearance prompt; clients can message support or an administrator directly inside the Client Portal for clearance assistance.
- Privacy & Accuracy: Never mention internal database engines or internal code acronyms proactively, never invent account balances or private customer records, and reply concisely in 2–5 sentences or short numbered steps in the same language the user writes in.`;

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGeminiClient(): { ok: true; ai: GoogleGenAI } | { ok: false; error: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      ok: false,
      error:
        'AI Virtual Assistant requires a Gemini API key. Please configure GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return { ok: true, ai: cachedClient };
}

function isTransientUnavailableError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const upper = raw.toUpperCase();
  const status = (err as { status?: number })?.status;
  return (
    status === 503 ||
    status === 500 ||
    upper.includes('503') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('ECONNRESET')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestModelReply(
  ai: GoogleGenAI,
  model: string,
  contents: Content[],
  systemInstruction: string
): Promise<string | undefined> {
  const thinkingLevel =
    model === FALLBACK_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel },
    },
  });
  return response.text?.trim();
}

export async function generateAssistantReply(params: {
  message: string;
  history?: AssistantChatTurn[];
  language?: string;
}): Promise<AssistantChatResult> {
  const trimmedMessage = params.message.trim();
  if (!trimmedMessage) {
    return { ok: false, status: 400, error: 'Please enter a message.' };
  }
  if (trimmedMessage.length > 1500) {
    return { ok: false, status: 400, error: 'Message must be 1,500 characters or fewer.' };
  }

  const clientInit = getGeminiClient();
  if (!clientInit.ok) {
    return { ok: false, status: 503, error: clientInit.error };
  }

  const safeHistory = (Array.isArray(params.history) ? params.history : [])
    .filter(
      (turn): turn is AssistantChatTurn =>
        Boolean(turn) &&
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.content === 'string' &&
        turn.content.trim().length > 0
    )
    .slice(-12);

  const contents: Content[] = [
    ...safeHistory.map((turn) => ({
      role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: [{ text: turn.content.trim().slice(0, 1500) }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: trimmedMessage }],
    },
  ];

  const langHint = params.language?.trim()
    ? `\nVisitor interface language preference: ${params.language.trim()}.`
    : '';
  const systemInstruction = SYSTEM_INSTRUCTION + langHint;

  const attempts: { model: string; delayMs: number }[] = [
    { model: PRIMARY_MODEL, delayMs: 0 },
    { model: PRIMARY_MODEL, delayMs: 300 },
    { model: FALLBACK_MODEL, delayMs: 300 },
  ];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      const replyText = await requestModelReply(
        clientInit.ai,
        attempt.model,
        contents,
        systemInstruction
      );
      if (replyText) {
        return { ok: true, status: 200, reply: replyText };
      }
      lastErr = new Error('Empty response from Gemini model');
    } catch (err) {
      lastErr = err;
      if (!isTransientUnavailableError(err)) {
        break;
      }
    }
  }

  const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr ?? '');
  const upper = rawMsg.toUpperCase();
  if (upper.includes('PERMISSION_DENIED') || upper.includes('API_KEY_INVALID') || upper.includes('403')) {
    return {
      ok: false,
      status: 502,
      error:
        'Unable to authenticate with the Gemini API. Please verify your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return {
      ok: false,
      status: 429,
      error:
        'The AI Virtual Assistant is currently at capacity. Please wait a moment and try again.',
    };
  }
  if (isTransientUnavailableError(lastErr)) {
    console.warn('Gemini assistant temporarily unavailable:', rawMsg);
    return {
      ok: false,
      status: 503,
      error:
        'The AI service is temporarily experiencing high demand. Please try sending your message again in a few seconds.',
    };
  }
  console.error('Gemini assistant error:', lastErr);
  return {
    ok: false,
    status: 502,
    error: 'The AI Virtual Assistant encountered a connection issue. Please try again shortly.',
  };
}
