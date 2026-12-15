import type { AgentProvider } from './types';

function readEnvString(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

const API_ORIGIN = readEnvString(import.meta.env.VITE_API_ORIGIN, 'https://api.autosca.cloud').replace(/\/+$/, '');
const DEV_PROXY_PREFIX = '/api-auth';

export interface AiProviderConfig {
  label: string;
}

export const appConfig = {
  api: {
    origin: API_ORIGIN,
    devProxyPrefix: DEV_PROXY_PREFIX,
    sessionBase: import.meta.env.DEV ? DEV_PROXY_PREFIX : API_ORIGIN,
  },
  site: {
    url: readEnvString(import.meta.env.VITE_SITE_URL, 'https://autosca.cloud/'),
    communityUrl: readEnvString(import.meta.env.VITE_COMMUNITY_URL, 'https://community.autosca.cloud'),
    privacyPolicyUrl: 'https://github.com/AutoSCA/privacy-policy/blob/main/README.md',
  },
  pagination: {
    listPageSize: 20,
    reportPageSize: 50,
  },
  polling: {
    intervalMs: 500,
    hourlyRefreshSecond: 10,
  },
  ai: {
    providers: {
      gemini: {
        label: 'Gemini',
      },
      openai: {
        label: 'OpenAI',
      },
      anthropic: {
        label: 'Claude',
      },
    } satisfies Record<AgentProvider, AiProviderConfig>,
  },
} as const;
