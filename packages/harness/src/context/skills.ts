/**
 * opendevv/harness/skills.ts
 *
 * Skill ranking over the catalog in assets/data/skills.js: tokenises the task, scores names, descriptions and
 * category hints, and explains each pick. loadSkillBody() returns the skill instructions (see skills/playbooks).
 */
import type { Skill } from '../../../protocol/src/domain';
import { composeSkill, repairCatalog, toAgentBrief } from '../../../skills/src';
/* ───────────── skills ───────────── */
const STOP = new Set(
  'a an the and or for to of in on with by at from into as is are be it this that these those my our your me we you i build make create add write use using can should would want need please new app page simple small quick some any all more also just like via each per'.split(
    ' ',
  ),
);

export const tokens = (s?: any) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\- ]/g, ' ')
    .split(/[\s\-./]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));

/** Request words that point at a catalog category (catalog ids from assets/data/skills.js). */
const CAT_HINTS = {
  frontend:
    'ui html css react page landing component layout responsive tailwind animation dashboard website web form button theme frontend timer game canvas chart',
  testing: 'test tests testing qa e2e unit playwright jest vitest coverage regression',
  security: 'auth login security secure vulnerability secret oauth jwt permission xss csrf encrypt',
  backend: 'api server endpoint rest graphql node express backend webhook service',
  data: 'sql postgres database db schema migration csv analytics data sqlite',
  devops: 'deploy docker kubernetes ci cd pipeline actions cloud aws infra terraform',
  docs: 'readme docs documentation contributing changelog guide markdown',
  review: 'review refactor pr commit git lint clean',
  debugging: 'debug fix error crash slow performance perf leak bug broken',
  mobile: 'ios android mobile native flutter swift kotlin',
  design: 'design figma image svg icon brand color typography pptx pdf slides',
  ai: 'ai llm agent mcp prompt claude openai embedding rag model',
  planning: 'plan architecture spec prd roadmap',
  languages: 'typescript python rust go java ruby php vue svelte angular next nuxt django rails laravel',
  productivity: 'slack notion jira linear calendar email gmail',
  research: 'research search scrape crawl',
};

let IDX: any = null;

function index() {
  const cat = typeof window !== 'undefined' && window.OPENDEVV_SKILLS;
  if (!cat || !cat.skills) return null;
  if (IDX && IDX.src === cat) return IDX;
  repairCatalog(cat); // move mis-filed skills to the category their name and description point to
  const df = new Map();
  const docs = cat.skills.map((sk) => {
    const name = tokens(sk.name);
    const desc = tokens(sk.desc);
    const set = new Set([...name, ...desc]);
    set.forEach((w) => df.set(w, (df.get(w) || 0) + 1));
    return { sk, name: new Set(name), desc: new Set(desc) };
  });
  IDX = {
    src: cat,
    docs,
    df,
    n: docs.length,
    labels: Object.fromEntries((cat.categories || []).map((c) => [c.id, c.label])),
  };
  return IDX;
}

/**
 * Rank skills for a request. Name hits weigh 3×, description hits 1×, both scaled by inverse document frequency;
 * categories the request points at add a boost. At most two skills per category so the picks cover the task.
 * @returns {{ skill: object, score: number, category: string, why: string[] }[]}
 */
export function matchSkills(text?: any, k = 4, { prefer = [], soft = '' }: any = {}) {
  const ix = index();
  if (!ix) return [];
  const q = [...new Set(tokens(text))];
  const softQ = new Set(tokens(soft).filter((w) => !q.includes(w)));
  const all = [...q, ...softQ];
  const hot = new Set(
    Object.entries(CAT_HINTS)
      .filter(([, words]: any) => words.split(' ').some((w: any) => all.includes(w)))
      .map(([c]: any) => c),
  );
  const SRC = { anthropic: 1.2, voltagent: 0.4, composio: 0.4, travisvn: 0.3, claudecode: 0, cursorrules: -3 };
  // Languages and stack words say little about what the task needs; they count at a quarter so framework rule files don't win.
  const TECH = new Set(
    'html css javascript js typescript ts react vue angular svelte tailwind node nodejs express python localstorage json sql api rest web vanilla dom'.split(
      ' ',
    ),
  );
  const scored = [];
  for (const d of ix.docs) {
    let s = 0;
    const why = [];
    let nameHits = 0;
    for (const w of all) {
      const idf = Math.log(1 + ix.n / (1 + (ix.df.get(w) || 0))) * (softQ.has(w) ? 0.35 : 1) * (TECH.has(w) ? 0.25 : 1);
      if (d.name.has(w) && nameHits < 3) {
        s += 3 * idf;
        nameHits++;
        why.push(w);
      } else if (d.desc.has(w)) {
        s += idf;
        why.push(w);
      }
    }
    const pref = prefer.includes(d.sk.name);
    if (!s && !pref) continue;
    if (!hot.has(d.sk.category) && new Set(why).size < 2) s *= 0.6; // one stray word in an unrelated category is weak evidence
    if (hot.has(d.sk.category)) s += 2.2;
    s += ((SRC as any)[d.sk.source] || 0) + (d.sk.owner === 'anthropics' ? 1.5 : 0);
    if (pref) s += 8;
    scored.push({
      skill: d.sk,
      score: s,
      category: ix.labels[d.sk.category] || d.sk.category,
      why: [...new Set(why)].slice(0, 4),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  const out = [];
  const per: Record<string, any> = {};
  const seen = new Set();
  for (const r of scored) {
    const c = r.skill.category;
    const nm = r.skill.name.toLowerCase();
    if ((per[c] || 0) >= 2 || seen.has(nm)) continue;
    seen.add(nm);
    per[c] = (per[c] || 0) + 1;
    out.push(r);
    if (out.length >= k) break;
  }
  const top = out[0] ? out[0].score : 1;
  return out.filter((r) => r.score >= top * 0.35);
}

const bodyCache = new Map<string, string | null>();

/** The upstream SKILL.md for a catalog entry that has a raw URL (5 s timeout, cached); null when unavailable. */
export async function fetchOriginalSkill(skill?: Skill): Promise<string | null> {
  if (!skill || !skill.raw) return null;
  if (bodyCache.has(skill.raw)) return bodyCache.get(skill.raw) ?? null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(skill.raw, { signal: ctl.signal });
    const text = r.ok ? (await r.text()).replace(/^---[\s\S]*?---\s*/, '').slice(0, 5000) : null;
    bodyCache.set(skill.raw, text);
    return text;
  } catch {
    bodyCache.set(skill.raw, null);
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Instructions an agent receives for a picked skill. Every skill has them: the upstream SKILL.md when the catalog
 * links a raw file and it loads, otherwise the composed playbook (category workflow, technology specifics, quality
 * bar and checks; see src/opendevv/skills). Never empty.
 */
export async function loadSkillBody(skill?: Skill): Promise<string | null> {
  if (!skill) return null;
  const original = await fetchOriginalSkill(skill);
  if (original) return original;
  const repo = sourceRepo(skill);
  return toAgentBrief(composeSkill(skill, repo));
}

/** "VoltAgent/awesome-agent-skills" for a catalog entry, from the catalog's source list. */
export function sourceRepo(skill?: Skill): string {
  const cat = typeof window !== 'undefined' && window.OPENDEVV_SKILLS;
  const src = cat && cat.sources ? cat.sources.find((x) => x.id === (skill && skill.source)) : null;
  return src ? src.repo : (skill && skill.source) || '';
}
