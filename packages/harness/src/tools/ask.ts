/**
 * packages/harness/src/tools/ask.ts
 *
 * ask_user: the agent asks the user one question and waits for the answer. The question takes the approval path
 * (Engine.waitForUser, then the page's approve callback), so it shows as a card in the run, raises the same notice in
 * another session, and ends with the run. Asking changes nothing, so it works in every mode, plan mode included. Only
 * pages that can show the question card set settings.askUser.
 */
import type { Engine } from '../Engine';
import type { ToolSpec } from '../registry';

const MAX_QUESTION = 1000;
const MAX_OPTIONS = 6;
const MAX_OPTION = 120;
const MAX_ANSWER = 4000;

/** Up to six distinct, non-empty options of at most 120 characters. */
function optionsOf(value: unknown) {
  if (!Array.isArray(value)) return [];
  const all = value.map((o) => String(o ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_OPTION)).filter(Boolean);
  return [...new Set(all)].slice(0, MAX_OPTIONS);
}

export function askUserTool(self: Engine): ToolSpec {
  return {
    name: 'ask_user',
    kind: 'ask',
    description:
      'Ask the user one short question and wait for the answer. Use it only when the choice is theirs or the request is ambiguous and a wrong guess would waste work. Offer likely answers as options. Never ask for passwords or keys.',
    input_schema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'One question, in plain words.' },
        options: {
          type: 'array',
          items: { type: 'string' },
          description: 'Up to 6 short answers to pick from. The user can also type their own.',
        },
      },
      required: ['question'],
    },
    run: async ({ question, options }: any, agent?: any) => {
      const text = String(question ?? '').trim().slice(0, MAX_QUESTION);
      if (!text) throw new Error('Provide the question to ask.');
      self.checkAbort();
      const ans = await self.waitForUser(agent, { tool: 'ask_user', kind: 'question', question: text, options: optionsOf(options) });
      const answer = ans && typeof ans === 'object' && typeof ans.answer === 'string' ? ans.answer.trim().slice(0, MAX_ANSWER) : '';
      if (!answer) return 'The user skipped the question. Continue with your best judgement and state the assumption you made.';
      return 'The user answered: ' + answer;
    },
  };
}
