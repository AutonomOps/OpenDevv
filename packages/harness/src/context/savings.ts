/**
 * opendevv/harness/savings.ts
 *
 * The savings meter on the AI Coding harness: what this run cost and how long it took, compared with the same work
 * on four premium models, plus the human time the harness absorbed (evaluator rounds a person would otherwise have
 * driven as re-asks, criteria it verified, the brief it wrote). Inputs are measured from the live run; the speed
 * figures and the human-time constants are documented estimates (docs/10-kickass-enhancements-…md).
 *
 *   cost(model)        = in × price_in + out × price_out                 (list prices, USD per million tokens)
 *   modelTime(model)   = calls × first_token + out / tokens_per_second   (seconds)
 *   toolTime           = max(0, wall − modelTime(actual))                (tests, previews, file I/O: same on any model)
 *   refTotal           = toolTime + modelTime(reference)
 *   humanTime          = (rounds − 1) × re-ask + criteria × verify + brief
 */
import { MODEL_LABEL, priceOf } from '../../../providers/src/pricing';

export interface SpeedProfile {
  /** Output tokens per second. */
  tps: number;
  /** Seconds to first token. */
  ttft: number;
}

export interface RefModel extends SpeedProfile {
  id: string;
  label: string;
  price: [number, number];
  /** True when the speed comes from a published measurement rather than an estimate. */
  measured: boolean;
  robot: string;
}

/** Premium references, December 2026 list prices. GPT-6.2 Astra speed per OpenRouter; the others are estimates. */
export const REFERENCES: RefModel[] = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', price: [4, 20], tps: 50, ttft: 3, measured: false, robot: 'bot-reasoner' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2', price: [8, 40], tps: 35, ttft: 5, measured: false, robot: 'bot-architect' },
  { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra', price: [8, 40], tps: 38, ttft: 4, measured: true, robot: 'bot-researcher' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', price: [3, 15], tps: 60, ttft: 3, measured: false, robot: 'bot-thinker' },
];

/** Speed estimates for the models OpenDevv runs on (used to separate model time from tool time). */
const SPEED: Record<string, SpeedProfile> = {
  'claude-haiku-5-5': { tps: 150, ttft: 0.8 },
  'claude-haiku-4-5': { tps: 120, ttft: 0.9 },
  'claude-sonnet-5-5': { tps: 75, ttft: 1.5 },
  'claude-opus-5-5': { tps: 50, ttft: 3 },
  'deepseek-flash': { tps: 120, ttft: 1 },
  'deepseek-v4-pro': { tps: 45, ttft: 2.5 },
  'gemini-3.8-flash': { tps: 160, ttft: 0.8 },
  'gemini-3.1-pro-preview': { tps: 60, ttft: 2.5 },
};

/** Human-time constants (minutes), editable in one place. */
export const ASSUME = { reaskMin: 6, verifyMinPerCriterion: 0.75, briefMin: 3 };

export interface RunMeasure {
  model: string;
  inTok: number;
  outTok: number;
  calls: number;
  wallMs: number;
  /** Evaluator rounds so far. */
  rounds: number;
  /** Contract criteria the evaluator checks. */
  criteria: number;
}

export interface RefSaving {
  ref: RefModel;
  refCost: number;
  costSaved: number;
  /** How many times cheaper the actual run is (1 = same). */
  costRatio: number;
  refSec: number;
  timeSavedSec: number;
}

export interface Savings {
  model: string;
  modelLabel: string;
  actualCost: number | null;
  wallSec: number;
  humanMin: number;
  parts: { reask: number; verify: number; brief: number };
  refs: RefSaving[];
}

const cost = (p: number[], inTok: number, outTok: number) => (inTok * p[0] + outTok * p[1]) / 1e6;
const modelTime = (s: SpeedProfile, calls: number, outTok: number) => calls * s.ttft + outTok / s.tps;

export function measureSavings(m: RunMeasure): Savings {
  const bare = String(m.model || '').split('/').pop() || '';
  const own = priceOf(bare);
  const actualCost = own ? cost(own, m.inTok, m.outTok) : null;
  const wallSec = Math.max(0, m.wallMs / 1000);
  const speed = SPEED[bare] || { tps: 60, ttft: 2 };
  const toolSec = Math.max(0, wallSec - modelTime(speed, m.calls, m.outTok));
  const parts = {
    reask: Math.max(0, m.rounds - 1) * ASSUME.reaskMin,
    verify: m.criteria * ASSUME.verifyMinPerCriterion,
    brief: m.calls > 0 ? ASSUME.briefMin : 0,
  };
  const refs = REFERENCES.map((ref) => {
    const refCost = cost(ref.price, m.inTok, m.outTok);
    const refSec = toolSec + modelTime(ref, m.calls, m.outTok);
    return {
      ref,
      refCost,
      costSaved: actualCost == null ? 0 : refCost - actualCost,
      costRatio: actualCost && actualCost > 0 ? refCost / actualCost : 0,
      refSec,
      timeSavedSec: refSec - wallSec,
    };
  });
  return { model: bare, modelLabel: (MODEL_LABEL as Record<string, string>)[bare] || bare || 'your model', actualCost, wallSec, humanMin: parts.reask + parts.verify + parts.brief, parts, refs };
}

export const fmtUsd = (n: number): string => (Math.abs(n) >= 1 ? '$' + n.toFixed(2) : Math.abs(n) >= 0.01 ? '$' + n.toFixed(3) : '$' + n.toFixed(4));
export const fmtDur = (sec: number): string => {
  const s = Math.abs(Math.round(sec));
  return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
};
