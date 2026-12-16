/**
 * extras/amplify/library.ts
 *
 * Amplify Prompt's building blocks: prompt decorators (reasoning styles appended to the instructions), intent
 * detection (what kind of task the instructions describe, with guidance for each), and the chat products the
 * finished prompt can be opened in.
 */

export interface Decorator {
  id: string;
  label: string;
  blurb: string;
  text: string;
}

export const DECORATORS: Decorator[] = [
  { id: 'task', label: 'Instruction task', blurb: 'Step-by-step implementation', text: 'Work through this as an implementation task. First list the steps you will take, then carry them out one by one. Show complete code for every changed file, not fragments.' },
  { id: 'ultra', label: 'Ultra thinking', blurb: 'Several approaches, then decide', text: 'Before answering, think it through: restate the problem, consider at least two approaches with their trade-offs, choose one and explain why, then answer. Flag any assumption you had to make.' },
  { id: 'devil', label: "Devil's advocate", blurb: 'Hunt for flaws and edge cases', text: 'Challenge the request and the code: list edge cases, failure modes, security issues and hidden assumptions that could break the solution, then address each one.' },
  { id: 'socratic', label: 'Socratic', blurb: 'Clarify by asking first', text: 'If anything important is ambiguous, ask up to three precise clarifying questions first. Otherwise state your assumptions explicitly and proceed.' },
  { id: 'eli5', label: 'Explain simply', blurb: 'Plain language, no jargon', text: 'Explain the answer in plain language a newcomer can follow: define every technical term, use a short analogy where it helps, and keep paragraphs short.' },
  { id: 'best', label: 'Best practices', blurb: 'Industry-standard patterns', text: 'Follow current best practices for the languages and frameworks in these files: idiomatic code, strong typing, error handling, accessibility and security. Point out where the existing code deviates from them.' },
  { id: 'review', label: 'Code review', blurb: 'Severity-ranked findings', text: 'Review the code like a senior engineer: findings ranked by severity with file and line references, the reason each matters, and a concrete fix. End with what is done well.' },
  { id: 'perf', label: 'Performance', blurb: 'Measure, then optimise', text: 'Focus on performance: identify the hot paths, explain the cost of each, propose optimisations ordered by impact, and say how to measure the improvement.' },
];

export interface Intent {
  id: string;
  group: 'Development' | 'Analysis' | 'Documentation' | 'Optimization';
  label: string;
  match: RegExp;
  guidance: string;
}

export const INTENTS: Intent[] = [
  { id: 'implement_feature', group: 'Development', label: 'Implement a feature', match: /\b(add|implement|build|create|support|introduce|new feature)\b/i, guidance: 'Describe the expected behaviour, the files to change and how it will be tested.' },
  { id: 'fix_bug', group: 'Development', label: 'Fix a bug', match: /\b(fix|bug|broken|error|crash|fails?|exception|issue|wrong)\b/i, guidance: 'Include the exact error, steps to reproduce and what you expected instead.' },
  { id: 'refactor_code', group: 'Development', label: 'Refactor', match: /\b(refactor|clean ?up|restructure|simplify|extract|rename|reorgani[sz]e)\b/i, guidance: 'State what must not change in behaviour and what "cleaner" means here.' },
  { id: 'add_tests', group: 'Development', label: 'Add tests', match: /\b(tests?|coverage|spec|unit|e2e|jest|vitest|pytest)\b/i, guidance: 'Name the test framework and the behaviours to pin down.' },
  { id: 'analyze_complexity', group: 'Analysis', label: 'Analyse complexity', match: /\b(complex|complexity|understand|how does|walk ?through)\b/i, guidance: 'Ask for a walkthrough in execution order and the riskiest parts.' },
  { id: 'review_architecture', group: 'Analysis', label: 'Review architecture', match: /\b(architecture|design|structure|layers?|modules?|coupling)\b/i, guidance: 'Ask for the current structure, its trade-offs and a target structure.' },
  { id: 'identify_patterns', group: 'Analysis', label: 'Identify patterns', match: /\b(patterns?|duplicat|similar|anti-?pattern|smell)\b/i, guidance: 'Ask for concrete instances with file references.' },
  { id: 'security_review', group: 'Analysis', label: 'Security review', match: /\b(secur|vuln|auth|inject|xss|csrf|secret|permission)\b/i, guidance: 'Ask for exploitable paths first, with severity and fixes.' },
  { id: 'generate_docs', group: 'Documentation', label: 'Generate docs', match: /\b(docs?|documentation|readme|guide)\b/i, guidance: 'Name the audience and the format (README, API reference, guide).' },
  { id: 'write_tutorial', group: 'Documentation', label: 'Write a tutorial', match: /\b(tutorial|how ?to|step[- ]by[- ]step|teach)\b/i, guidance: 'State the reader’s starting point and the end result.' },
  { id: 'add_comments', group: 'Documentation', label: 'Add comments', match: /\b(comment|jsdoc|docstring|annotate)\b/i, guidance: 'Ask for doc comments on public APIs only, without changing code.' },
  { id: 'explain_code', group: 'Documentation', label: 'Explain code', match: /\b(explain|what does|why does|meaning)\b/i, guidance: 'Say how deep the explanation should go.' },
  { id: 'improve_performance', group: 'Optimization', label: 'Improve performance', match: /\b(performance|faster|slow|speed|latency|optimi[sz])\b/i, guidance: 'Give current numbers and the target.' },
  { id: 'reduce_bundle', group: 'Optimization', label: 'Reduce bundle size', match: /\b(bundle|size|tree-?shak|lazy|split)\b/i, guidance: 'Mention the bundler and the current size.' },
  { id: 'enhance_security', group: 'Optimization', label: 'Harden security', match: /\b(harden|hardening|rate limit|csp|headers)\b/i, guidance: 'List the threats you care about most.' },
  { id: 'improve_accessibility', group: 'Optimization', label: 'Improve accessibility', match: /\b(a11y|accessib|aria|screen ?reader|keyboard|contrast)\b/i, guidance: 'Name the WCAG level you target.' },
];

/** The best-matching intents for some instructions (most specific first). */
export function detectIntents(text: string, max = 2): Intent[] {
  const t = String(text || '');
  if (!t.trim()) return [];
  return INTENTS.map((i) => ({ i, n: (t.match(new RegExp(i.match.source, 'gi')) || []).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.i);
}

export interface ChatProduct {
  id: string;
  name: string;
  url: string;
  color: string;
}

/** Where a finished prompt can be pasted. Opening copies the prompt first. */
export const CHAT_PRODUCTS: ChatProduct[] = [
  { id: 'claude', name: 'Claude', url: 'https://claude.ai/new', color: '#D97757' },
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/', color: '#10A37F' },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app', color: '#4285F4' },
  { id: 'deepseek', name: 'DeepSeek', url: 'https://chat.deepseek.com/', color: '#4D6BFE' },
  { id: 'perplexity', name: 'Perplexity', url: 'https://www.perplexity.ai/', color: '#20808D' },
  { id: 'mistral', name: 'Mistral', url: 'https://chat.mistral.ai/', color: '#FA520F' },
  { id: 'cohere', name: 'Cohere', url: 'https://coral.cohere.com/', color: '#39594D' },
  { id: 'huggingchat', name: 'HuggingChat', url: 'https://huggingface.co/chat/', color: '#FFB000' },
  { id: 'phind', name: 'Phind', url: 'https://www.phind.com/', color: '#5B5BD6' },
  { id: 'you', name: 'You.com', url: 'https://you.com/', color: '#9D4EDD' },
  { id: 'poe', name: 'Poe', url: 'https://poe.com/', color: '#5D5CDE' },
  { id: 'copilot', name: 'Copilot', url: 'https://copilot.microsoft.com/', color: '#0078D4' },
];
