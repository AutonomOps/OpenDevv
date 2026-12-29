/**
 * opendevv/skills/methods.ts
 *
 * Working methods: the order of work for a whole request, where a skill adds knowledge about one topic. Each method has
 * stages, and each stage says what must be true before the next one starts. harness/src/context/methods.ts picks at
 * most one per request.
 *
 * The methods follow the ideas of two open-source projects, Superpowers and GSD Core. As with the curated skills, the
 * text is written for OpenDevv and not copied from them; `basis` credits the project and links to it.
 */

export type MethodId = 'debug' | 'build' | 'phases';

export interface MethodStage {
  title: string;
  /** What to do, written as instructions to an agent. */
  work: string;
  /** What must be true before the next stage starts. */
  done: string;
}

export interface Method {
  id: MethodId;
  name: string;
  /** When OpenDevv picks it, for Settings. */
  when: string;
  basis: { name: string; url: string };
  stages: MethodStage[];
}

const SUPERPOWERS = { name: 'Superpowers', url: 'https://github.com/obra/superpowers' };
const GSD = { name: 'GSD Core', url: 'https://github.com/open-gsd/gsd-core' };

export const METHODS: Method[] = [
  {
    id: 'debug',
    name: 'Systematic debugging',
    when: 'Bugs, crashes and wrong results',
    basis: SUPERPOWERS,
    stages: [
      { title: 'Reproduce', work: 'Make the failure happen with the smallest test, command or preview step.', done: 'you saw it fail, or said what prevents it' },
      { title: 'Trace', work: 'Follow the wrong value or error back to where it starts. Compare with similar code that works.', done: 'you can name the place and the reason' },
      { title: 'Confirm', work: 'Test that one cause with one small check. If it is wrong, undo and look again instead of stacking changes.', done: 'the evidence fits the cause' },
      { title: 'Fix', work: 'Where the project has tests, add one that fails for this cause. Then make the smallest change at the cause, not the symptom.', done: 'the failure is gone' },
      { title: 'Verify', work: 'Run the new test and the existing checks again.', done: 'you can report what you ran and its result' },
    ],
  },
  {
    id: 'build',
    name: 'Design, plan, test first',
    when: 'New features and behaviour',
    basis: SUPERPOWERS,
    stages: [
      { title: 'Understand', work: 'Read the code the change touches. Ask the user only about a choice that changes the result and that the code does not settle.', done: 'open choices are answered or stated as assumptions' },
      { title: 'Design', work: 'Compare two or three approaches briefly and take the simplest one that fits this codebase.', done: 'you can say why in a sentence' },
      { title: 'Plan', work: 'List small steps in the todo list, each with its files and the check that proves it.', done: 'every part of the request has a step' },
      { title: 'Build', work: 'For each step write a failing test, then just enough code to pass it. Without a test setup, use another check such as the preview.', done: 'the check of each step passes' },
      { title: 'Verify', work: 'Reread the whole change against the request and run all the checks.', done: 'you can report what you ran and its result' },
    ],
  },
  {
    id: 'phases',
    name: 'Phased build',
    when: 'Whole apps, migrations and rewrites',
    basis: GSD,
    stages: [
      { title: 'Discuss', work: 'Write down the decisions the request leaves open. Ask the user about the ones only they can make.', done: 'the decisions are settled or stated as assumptions' },
      { title: 'Split', work: 'Divide the work into phases that each end with something that works, and put them in the todo list in order.', done: 'the phases cover the whole goal' },
      { title: 'Plan the phase', work: 'Give the next phase two to four tasks, each with its files and its check.', done: 'no task depends on a later one' },
      { title: 'Build the phase', work: 'Finish its tasks before you touch the next phase. Keep the todo list current: it is what remains when the context is reset.', done: 'the check of each task passes' },
      { title: 'Verify the phase', work: 'Use the result as a user would and fix the gaps. Then go back to stage 3 for the next phase.', done: 'the phase works on its own' },
      { title: 'Finish', work: 'Check the whole result against the goal.', done: 'you can list what works and what is left' },
    ],
  },
];

export const methodById = (id?: string): Method | undefined => METHODS.find((m) => m.id === id);

/** The stages as an agent reads them. */
export const methodBrief = (method: Method): string =>
  method.stages.map((s, i) => `${i + 1}. ${s.title}: ${s.work} Done when ${s.done}.`).join('\n');
