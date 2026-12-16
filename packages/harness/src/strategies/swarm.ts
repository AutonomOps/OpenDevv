/**
 * OpenDevv-v0/engine/strategies/swarm.ts
 *
 * Swarm: a lead splits the work into packages with enforced file ownership, workers run in parallel, an integrator
 * wires the pieces together and an evaluator checks the result.
 */
import { CLOUD_RULES, buildRules } from '../rules';
import { evaluate } from './verification';
import { normPath } from '../../../workspaces/src/paths';
import type { Engine } from '../Engine';

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const swarmMethods = {
  async runSwarm(this: Engine, prompt?: any, history?: any) {
    const constraints = this.ws.kind === 'cloud' ? CLOUD_RULES : 'Existing project — follow its stack and conventions.';
    this.emit({
      type: 'graph',
      strategy: 'swarm',
      nodes: [
        ['lead', 'Lead'],
        ['workers', 'Workers'],
        ['integrate', 'Integrator'],
        ['qa', 'Evaluator'],
        ['ship', 'Ship'],
      ],
    });
    this.node('lead', 'running', 'decomposing');
    this.emit({
      type: 'phase',
      agent: 'lead',
      title: 'Lead',
      detail: 'Splitting the work into packages with file ownership',
    });
    const plan = await this.json(
      'lead',
      this.sys(
        'the lead of a multi-agent build',
        `Split the work into 2–4 packages that separate workers build in parallel. Every file belongs to exactly one package (ownership is enforced, overlapping writes are rejected). Define the shared interfaces first so the pieces fit: element ids, CSS class names, global function names, data shapes, file names and load order. Constraints: ${constraints}\nReturn ONLY JSON: {"title": str, "interfaces": str, "packages": [{"id": "A", "title": str, "owns": ["path"], "brief": str}], "integration": str}`,
      ),
      `Request: ${prompt}`,
      { tools: this.ws.kind === 'cloud' ? undefined : this.tools('read'), max_tokens: 4000 },
    );
    const packages = (plan.packages || [])
      .slice(0, 4)
      .map((p: any, i: any) => ({ ...p, id: p.id || String.fromCharCode(65 + i), owns: (p.owns || []).map(normPath) }));
    const ids = new Set<string>();
    const claimed: string[] = [];
    if (packages.length < 2) throw new Error('A swarm requires at least two packages.');
    for (const item of packages) {
      if (typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id) || !item.owns.length) {
        throw new Error('Each worker needs a unique ID and at least one owned file.');
      }
      ids.add(item.id);
      for (const file of item.owns) {
        if (!file || claimed.some(other => file === other || file.startsWith(other + '/') || other.startsWith(file + '/'))) {
          throw new Error('Overlapping or missing package ownership.');
        }
      }
      claimed.push(...item.owns);
    }
    const failures: string[] = [];
    this.emit({
      type: 'packages',
      packages,
      interfaces: plan.interfaces,
      integration: plan.integration,
      title: plan.title,
    });
    this.node('lead', 'done', `${packages.length} packages`);
    this.node('workers', 'running', `${packages.length} in parallel`);
    const results = await Promise.all(
      packages.map(async (p: any, i: any) => {
        await this.sleep(i * 1500); // stagger starts to stay under the API rate limit
        const agent = 'worker:' + p.id;
        this.emit({ type: 'worker', id: p.id, state: 'running' });
        try {
          const others = packages
            .filter((o: any) => o !== p)
            .map((o: any) => `${o.id} · ${o.title} owns ${o.owns.join(', ')}`)
            .join('\n');
          const text = await this.loop({
            agent,
            system: this.sys(
              `worker ${p.id} in a team of ${packages.length}`,
              buildRules(
                this.ws,
                `- You own ONLY: ${p.owns.join(', ')}. Writes elsewhere are rejected. Do not wait for other workers; build against the shared interfaces.\n- Skip check_preview unless you own index.html.\n`,
              ),
            ),
            prompt: `Overall request: ${prompt}\n\nShared interfaces:\n${plan.interfaces || '(none)'}\n\nYour package ${p.id} · ${p.title}:\n${p.brief}\n\nOther workers:\n${others}`,
            tools: this.tools('write', { owns: p.owns }),
            passes: 2,
            max_tokens: 12000,
          });
          this.emit({ type: 'worker', id: p.id, state: 'done' });
          return `${p.id} · ${p.title}: ${text.slice(0, 600)}`;
        } catch (e) {
          if (e.aborted) throw e;
          failures.push(p.id);
          this.emit({ type: 'worker', id: p.id, state: 'failed', error: e.message });
          return `${p.id} · ${p.title}: FAILED — ${e.message}`;
        }
      }),
    );
    this.node('workers', failures.length ? 'failed' : 'done');
    this.node('integrate', 'running', 'wiring packages together');
    this.emit({
      type: 'phase',
      agent: 'integrator',
      title: 'Integrator',
      detail: 'Wiring the packages together and fixing seams',
    });
    const text = await this.loop({
      agent: 'integrator',
      system: this.sys('the integrator', buildRules(this.ws)),
      prompt: `Request: ${prompt}\n\nIntegration plan: ${plan.integration || ''}\nShared interfaces: ${plan.interfaces || ''}\n\nWorker reports:\n${results.join('\n\n')}\n\nRead the files, wire everything together, fix mismatches between packages, run check_preview and fix every error.`,
      tools: this.tools('write'),
      passes: 2,
      max_tokens: 12000,
    });
    this.node('integrate', 'done');
    this.node('qa', 'running', 'final pass');
    this.emit({
      type: 'phase',
      agent: 'evaluator',
      title: 'Evaluator',
      detail: 'One QA pass over the integrated build',
    });
    const threshold = this.s.threshold ?? 7;
    let verdict = 'FAIL';
    try {
      const qa = await this.json(
        'evaluator',
        this.sys(
          'a skeptical QA engineer',
          `Test the integrated app like a user (check_preview, then run_in_preview). Grade 1–10: product_depth, functionality, visual_design, code_quality; threshold ${threshold}. Provide one finding per package using its exact ID as criterion. Final message ONLY JSON: {"scores": {...}, "findings": [{"criterion": str, "status": "PASS"|"FAIL", "detail": str}], "verdict": "PASS"|"FAIL", "summary": str}`,
        ),
        `Request: ${prompt}\nPackages: ${JSON.stringify(packages)}\nIntegrator note: ${text.slice(0, 1200)}`,
        { tools: this.tools('read', { qa: true }), max_tokens: 5000 },
      );
      this.checkAbort();
      const { scores, findings } = evaluate(qa, threshold, [...ids]);
      for (const id of failures) findings.push({ criterion: id, status: 'FAIL', detail: 'Worker failed.' });
      if (findings.length && findings.every(item => item.status === 'PASS')) verdict = 'PASS';
      this.emit({
        type: 'score',
        round: 1,
        scores,
        findings,
        verdict,
        summary: qa?.summary || '',
        threshold,
      });
    } catch (e) {
      if (e.aborted) throw e;
      this.emit({ type: 'error', agent: 'evaluator', message: 'Evaluator failed: ' + e.message });
    }
    this.node('qa', verdict === 'PASS' ? 'done' : 'failed', verdict);
    this.node('ship', verdict === 'PASS' ? 'done' : 'failed');
    return { text, verdict };
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type SwarmMethods = typeof swarmMethods;
