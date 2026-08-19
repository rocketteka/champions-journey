import type { IncomingMessage, ServerResponse } from 'node:http';

export interface AiConfig {
  key: string;
  baseUrl: string;
  model: string;
  dailyLimit: number;
  reasoningEffort: string;
}

export interface AiQuotaStore {
  get(key: string): number;
  set(key: string, value: number): void;
}

export interface AiHandlerOptions {
  quota?: AiQuotaStore;
  today?: () => string;
}

export const SYSTEM_PROMPT: string;
export function readAiConfig(env?: Record<string, string | undefined>): AiConfig;
export function astanaDay(now?: number): string;
export function cleanWho(raw: unknown): string;

export function createAiHandler(
  env?: Record<string, string | undefined>,
  opts?: AiHandlerOptions,
): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
