import type { IncomingMessage, ServerResponse } from 'node:http'

export function createCompanion(options?: { port?: number; announce?: (message: string) => void }): {
  handle(req: IncomingMessage, res: ServerResponse): Promise<boolean>
  close(): void
}
