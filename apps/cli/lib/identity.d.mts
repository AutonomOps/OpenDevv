import type { IncomingMessage, ServerResponse } from 'node:http'

export type ServerMode = 'companion' | 'browser-only'

export const IDENTITY_PATH: '/__opendevv/identity'
export function stateDir(env?: Record<string, string | undefined>, platform?: string, home?: string): string
export function createIdentity(options: { port: number; mode: ServerMode; version: string; dir?: string }): {
  handle(req: IncomingMessage, res: ServerResponse): boolean
  publish(): Promise<void>
  remove(): Promise<void>
}
export function verifyIdentity(options: { dir: string; port: number; nonce: string; answer: unknown }): Promise<boolean>
