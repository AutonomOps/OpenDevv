/**
 * packages/harness/src/context/methods.ts
 *
 * Picks the working method for a request (skills/src/methods.ts): debugging for a bug, design and test first for a new
 * feature, phases for a large job, and none for everything else. It runs locally and reads only what the user typed.
 *
 * What the request asks for first decides, not the words it contains: "Add a retry when the call fails" is a feature.
 * A small edit, a question, a refactor or a request in a language other than English gets no method.
 */
import type { MethodMatch } from '../../../protocol/src/domain';
import { methodBrief, methodById, type MethodId } from '../../../skills/src';

const LEAD = String.raw`(?:^|[.!?:;\n]\s*|,\s*(?:so|then)\s+)(?:[-*]\s+)?(?:(?:please|now|then|also|hey|hi|ok|okay|next)[,\s]+)*(?:(?:can|could|would|will) (?:you|we) (?:please )?|(?:i|we)(?:'d| would)? (?:want|like|need)(?: you)? to |(?:i|we) have to |let'?s |help me (?:to )?|(?:your|the) task is to )?`;
const VERBS = 'fix|debug|repair|resolve|troubleshoot|investigate|diagnose|solve|find out|add|build|create|implement|develop|design|introduce|extend|support|make|write|rename|convert|split|move|remove|delete|refactor|clean up|simplify|extract|change|update|replace|set|use|switch|bump|upgrade|migrate|port|rewrite|overhaul|rebuild|redesign|explain|describe|summari[sz]e|review|show|tell|list|check|run|format|translate|document|undo|revert';
const ASK = new RegExp(`${LEAD}(${VERBS})\\b\\s*([^.!?\\n]*)`, 'gi');
const FIX = /^(fix|debug|repair|resolve|troubleshoot|investigate|diagnose|solve|find out)$/;
const NEW = /^(add|build|create|implement|develop|design|introduce|extend|support)$/;
const LARGE = /^(migrate|port|rewrite|overhaul|rebuild|redesign)$/;

/** What is wrong, for a report that asks for nothing: "The login page crashes on submit". */
const BROKEN = /\b(bugs?|broken|crash(?:es|ed|ing)?|exception|regression|stack ?trace|traceback|(?:type|reference|syntax|range|value|key|attribute|import|runtime)error|(?:doesn'?t|does not|don'?t|isn'?t|is not|not|stopped) work(?:ing)?|fail(?:s|ed|ing)|hangs|freezes|memory leak|getting an? error|throws)\b/i;
const QUESTION = /^\s*(?:what|how|where|who|when|which|is|are|does|do|should)\b/i;
/** Fixes and additions that need no method. */
const COSMETIC = /\b(typos?|spelling|grammar|wording|indentation|formatting|whitespace|lint|punctuation|capitali[sz]ation)\b/i;
const SMALL = /^(?:an? |the |some |one |another |new )*(?:\w+ )?(?:comments?|logs?|log (?:line|statement)|line|space|link|icon|import|title|heading|label|text|word|todo|favicon|readme|changelog|docstrings?|docs|documentation|tests?|test suite|unit tests?|dependency|emoji)\b/i;
const THING = String.raw`(?:web ?|mobile |desktop )?(?:apps?|application|website|site|platform|product|system|codebase|repo(?:sitory)?|project|backend|front ?end|service|api|database|game|dashboard|store|shop|marketplace|cms|crm)`;
/** Words that make a build a large one. */
const SCOPE = new RegExp(String.raw`\b(from scratch|end[- ]to[- ]end|full[- ]stack|mvp|saas|in phases|phase by phase|milestones?|roadmap|(?:whole|entire|complete|full) ${THING})\b`, 'i');
const TARGET = new RegExp(String.raw`\b(${THING}|everything|from \S+(?: \S+){0,3} to \S+)\b`, 'i');

/** A new thing described without a verb: "I need a page that lists invoices", "Notes: a notes app with search". */
const WISH = /^\s*(?:[\w' -]{2,40}: )?(?:(?:i|we) (?:want|need) )?an? (?:[\w-]+ ){0,3}?(app|application|website|site|page|game|timer|tool|board|dashboard|editor|calculator|tracker|form|widget|component|api|service|script|extension|plugin|bot)\b(?: (?:with|that|which|for|where|to)\b|[.,]|\s*$)/i;

/** The text the user wrote, without code blocks and quoted code, whose words are not theirs. */
const prose = (text: string) => text.replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/`[^`\n]*`/g, ' x ').replace(/’/g, "'").slice(0, 4000);

function choose(text: string): { id: MethodId; why: string } | undefined {
  const said = prose(text);
  // The first thing the request asks for. "Make" and "write" ask for something new only before "a", "an" or "me".
  for (const [, word, rest] of said.matchAll(ASK)) {
    const verb = word.toLowerCase();
    if (FIX.test(verb)) return COSMETIC.test(rest) ? undefined : { id: 'debug', why: verb };
    const scope = said.match(SCOPE)?.[0].toLowerCase();
    if (LARGE.test(verb)) {
      const target = rest.match(TARGET)?.[0].toLowerCase();
      return target ? { id: 'phases', why: `${verb} ${target}` } : undefined;
    }
    const makes = verb === 'make' && /^(?:me |us )?an? /i.test(rest);
    const writes = verb === 'write' && /^(?:me |us )?an? .*\b(?:function|module|class|component|script|app|game|tool|page|service|endpoint|plugin|parser|server)\b/i.test(rest);
    if (!NEW.test(verb) && !makes && !writes) return undefined;
    if (SMALL.test(rest) || !rest.trim()) return undefined;
    return scope ? { id: 'phases', why: scope } : { id: 'build', why: verb };
  }
  const wish = said.match(WISH);
  if (wish) {
    const scope = said.match(SCOPE)?.[0].toLowerCase();
    return scope ? { id: 'phases', why: scope } : { id: 'build', why: wish[1].toLowerCase() };
  }
  const wrong = said.match(BROKEN)?.[0].toLowerCase();
  return wrong && !QUESTION.test(said) ? { id: 'debug', why: wrong } : undefined;
}

/** The method for a request, or undefined when it needs none. A `pin` from Settings wins over the choice made here. */
export function pickMethod(text?: string, pin?: string): MethodMatch | undefined {
  const pinned = methodById(pin);
  const pick = pinned ? { id: pinned.id, why: '' } : choose(String(text || ''));
  const method = pick && methodById(pick.id);
  if (!pick || !method) return undefined;
  return { id: method.id, name: method.name, basis: method.basis.name, url: method.basis.url, why: pick.why, pinned: !!pinned, instructions: methodBrief(method) };
}
