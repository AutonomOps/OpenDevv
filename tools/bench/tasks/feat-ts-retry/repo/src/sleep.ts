// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/** Resolves after `ms` milliseconds. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
