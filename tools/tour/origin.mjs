// The OpenDevv server that the rehearsals and captures drive, by default
// `pnpm web` on port 3001. OPENDEVV_BASE points them at another server of the
// same build, as it does for the shell and MCP browser suites.
export const origin = new URL(process.env.OPENDEVV_BASE || 'http://127.0.0.1:3001/').origin
