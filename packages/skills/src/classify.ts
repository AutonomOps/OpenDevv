/**
 * opendevv/skills/classify.ts
 *
 * Category repair for the skills catalog. The catalog was classified from README sections and keywords, which put
 * some skills in odd places (a co-authoring skill under Security, office formats under Design). On load we score each
 * skill against keyword rules per category, weighting words in the name three times words in the description, and
 * move it when the evidence clearly points elsewhere.
 */
import type { Skill, SkillsCatalog } from '../../protocol/src/domain';

/** Keyword rules per category id, in priority order (earlier wins a tie). */
const RULES: [string, RegExp][] = [
  ['docs', /\b(docs?|docx|word|pdf|readme|documentation|writing|writer|co-?author\w*|changelog|technical writ\w*|markdown|wiki|blog)\b/gi],
  ['testing', /\b(tests?|testing|qa|tdd|playwright|cypress|jest|vitest|pytest|e2e|selenium|coverage)\b/gi],
  ['security', /\b(security|secure|vuln\w*|pentest\w*|owasp|threat|cve|forensic\w*|malware|siem|exploit|secrets?)\b/gi],
  ['devops', /\b(docker|kubernetes|k8s|terraform|helm|devops|deploy\w*|aws|gcp|azure|cloudflare|ansible|infra\w*|ci\/cd|vercel|netlify|sre)\b/gi],
  ['data', /\b(sql|postgres\w*|mysql|mongo\w*|redis|database|etl|analytics|spark|pandas|dbt|snowflake|bigquery|xlsx|excel|spreadsheets?|csv)\b/gi],
  ['ai', /\b(ai|llm|agents?|mcp|prompts?|rag|embeddings?|openai|claude|gpt|gemini|langchain|ml|machine learning)\b/gi],
  ['mobile', /\b(ios|android|swift|swiftui|flutter|react[- ]native|expo|mobile|kotlin)\b/gi],
  ['frontend', /\b(react|vue|svelte|angular|next\.?js|nuxt|tailwind|css|frontend|ui|components?|web ?app)\b/gi],
  ['backend', /\b(api|apis|backend|server|rest|graphql|grpc|express|fastapi|django|rails|microservices?|webhooks?)\b/gi],
  ['review', /\b(code review|review\w*|git|commits?|pull requests?|lint\w*|refactor\w*)\b/gi],
  ['debugging', /\b(debug\w*|performance|profil\w*|optimi[sz]\w*|memory leak|troubleshoot\w*)\b/gi],
  ['planning', /\b(plan\w*|architect\w*|specs?|prd|roadmap|adr|requirements)\b/gi],
  ['design', /\b(design|figma|canvas|art|image|video|media|brand\w*|theme|logo|gif|svg|icons?|illustrat\w*|pptx|slides?|presentations?)\b/gi],
  ['research', /\b(research|search|scrap\w*|crawl\w*|web search|browse\w*)\b/gi],
  ['productivity', /\b(slack|notion|linear|jira|gmail|calendar|email|zapier|obsidian|asana|trello|todoist|meeting\w*)\b/gi],
  ['business', /\b(marketing|seo|sales|finance|legal|business|startup|pricing|growth|crm)\b/gi],
  ['languages', /\b(python|rust|golang|java|typescript|javascript|ruby|php|c\+\+|c#|elixir|scala|haskell|laravel|spring)\b/gi],
];

/** Scores every category for a skill. Name hits count 3, description hits 1. */
export function scoreCategories(skill: Pick<Skill, 'name' | 'desc'>): Record<string, number> {
  const name = String(skill.name || '').replace(/[-_]/g, ' ');
  const desc = String(skill.desc || '');
  const scores: Record<string, number> = {};
  for (const [id, re] of RULES) {
    const n = (name.match(re) || []).length;
    const d = (desc.match(re) || []).length;
    if (n || d) scores[id] = n * 3 + d;
  }
  return scores;
}

/** The category a skill should be in; keeps the catalog's choice unless the evidence for another is clearly stronger. */
export function classifySkill(skill: Skill): string {
  const scores = scoreCategories(skill);
  const current = scores[skill.category] || 0;
  let best = skill.category;
  let bestScore = current;
  for (const [id] of RULES) {
    const s = scores[id] || 0;
    if (s > bestScore) {
      best = id;
      bestScore = s;
    }
  }
  // Move only on a name hit (3+) or a clear margin over the current category.
  return bestScore >= 3 && bestScore >= current + 2 ? best : skill.category;
}

/** Re-classifies the whole catalog in place and recounts the categories. Returns how many skills moved. */
export function repairCatalog(cat: SkillsCatalog & { __repaired?: boolean }): number {
  if (!cat || !cat.skills || cat.__repaired) return 0;
  let moved = 0;
  for (const sk of cat.skills) {
    const next = classifySkill(sk);
    if (next !== sk.category) {
      sk.category = next;
      moved++;
    }
  }
  const counts: Record<string, number> = {};
  cat.skills.forEach((s) => (counts[s.category] = (counts[s.category] || 0) + 1));
  (cat.categories || []).forEach((c) => (c.count = counts[c.id] || 0));
  cat.__repaired = true;
  return moved;
}
