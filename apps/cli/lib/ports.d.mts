export const RESERVED_PORT: 3000
export const DEFAULT_PORT: 3001
export const FIRST_FALLBACK_PORT: 3002
export const LAST_FALLBACK_PORT: 3099

export type PortState = 'opendevv' | 'other' | 'free' | 'busy'

export function checkPort(value: unknown): number
export function probePort(port: number, options?: {
  dir?: string
  mode?: string
  version?: string
  timeout?: number
}): Promise<PortState>
export function readLastPort(dir: string): Promise<number | undefined>
export function rememberPort(dir: string, port: number): Promise<void>
export function reuseOrStart<T>(options: {
  port?: number | string
  last?: number
  mode?: string
  version?: string
  dir?: string
  start(port: number): Promise<T>
  probe?(port: number): Promise<PortState>
}): Promise<{ port: number; reused: true } | { port: number; reused: false; server: T }>
