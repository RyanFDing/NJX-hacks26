import dotenv from 'dotenv';

// Only load .env in non-test environments
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ quiet: true });
}

export interface Config {
  /** Password for the dashboard and API. */
  adminSecret: string;
  /** Public https URL of this server, used to check Twilio signatures and build webhook URLs. */
  publicBaseUrl: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  openaiApiKey: string;
  /** Base URL for the chat-completions screener (any OpenAI-compatible provider). */
  openaiBaseUrl: string;
  realtimeUrl: string;
  realtimeModel: string;
  realtimeVoice: string;
  transcribeModel: string;
  screenerModel: string;
  /** 'ga' (current) or 'beta' (the pre-May-2026 Realtime interface). */
  realtimeApi: 'ga' | 'beta';
  dbPath: string;
  port: number;
  trustProxy: boolean;
  /** Most calls screened at once, in all and for one person; more ring through with a caution. */
  maxScreenings: number;
  maxScreeningsPerPerson: number;
  /** Legacy single-person settings from the hackathon .env, imported once (see db.migrateLegacyEnv). */
  legacy: {
    twilioPhoneNumber?: string;
    recipientPhoneNumber?: string;
    recipientName?: string;
    ntfyTopic?: string;
    whitelistNumbers: string[];
  };
}

const REQUIRED_VARS = ['ADMIN_SECRET', 'PUBLIC_BASE_URL', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'OPENAI_API_KEY'] as const;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const missing = REQUIRED_VARS.filter(v => !env[v]);
  if (missing.length) throw new Error(`Missing required environment variable${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. See .env.example.`);
  if (env.ADMIN_SECRET!.length < 12) {
    throw new Error('ADMIN_SECRET must be at least 12 characters');
  }
  let base: URL;
  try {
    base = new URL(env.PUBLIC_BASE_URL!);
  } catch {
    throw new Error('PUBLIC_BASE_URL must be a full URL like https://guardline.example.com');
  }
  const whitelistRaw = env.WHITELIST_NUMBERS?.trim();

  return {
    adminSecret: env.ADMIN_SECRET!,
    publicBaseUrl: base.toString().replace(/\/+$/, ''),
    twilioAccountSid: env.TWILIO_ACCOUNT_SID!,
    twilioAuthToken: env.TWILIO_AUTH_TOKEN!,
    openaiApiKey: env.OPENAI_API_KEY!,
    openaiBaseUrl: (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    realtimeUrl: env.OPENAI_REALTIME_URL || 'wss://api.openai.com/v1/realtime',
    realtimeModel: env.REALTIME_MODEL || 'gpt-realtime-2.1-mini',
    realtimeVoice: env.REALTIME_VOICE || 'marin',
    transcribeModel: env.TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe',
    screenerModel: env.SCREENER_MODEL || 'gpt-4o-mini',
    realtimeApi: env.REALTIME_API === 'beta' ? 'beta' : 'ga',
    dbPath: env.DB_PATH || 'guardline.db',
    port: parseInt(env.PORT || '3000', 10),
    trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
    maxScreenings: positiveInt(env.MAX_SCREENINGS, 20),
    maxScreeningsPerPerson: positiveInt(env.MAX_SCREENINGS_PER_PERSON, 3),
    legacy: {
      twilioPhoneNumber: env.TWILIO_PHONE_NUMBER || undefined,
      recipientPhoneNumber: env.RECIPIENT_PHONE_NUMBER || undefined,
      recipientName: env.RECIPIENT_NAME || undefined,
      ntfyTopic: env.NTFY_TOPIC || undefined,
      whitelistNumbers: whitelistRaw ? whitelistRaw.split(',').map(n => n.trim()).filter(Boolean) : [],
    },
  };
}

function positiveInt(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : fallback;
}
