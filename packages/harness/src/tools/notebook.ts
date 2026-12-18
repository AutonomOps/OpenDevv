/**
 * OpenDevv-v0/engine/tools/notebook.ts
 *
 * notebook_edit: inserts, replaces or deletes one cell of a Jupyter notebook (.ipynb). The notebook JSON is parsed,
 * the one cell changes, and the JSON is written back with the file's own indentation and line endings; other cells,
 * their outputs and all metadata stay as they were. Replacing a code cell clears its outputs, which no longer match.
 */
import { diffStats } from '../../../workspaces/src/diff';
import { normPath } from '../../../workspaces/src/paths';
import type { ToolContext } from './index';
import type { ToolSpec } from '../registry';

const OPS = ['insert', 'replace', 'delete'];
const TYPES = ['code', 'markdown', 'raw'];
/** Cells listed on each side of the edited one in the result. */
const SPAN = 3;

const sourceText = (s: unknown) => (Array.isArray(s) ? s.join('') : String(s ?? ''));

/** Cell source as notebooks store it: a list of lines that keep their "\n" (Jupyter's style), or one string. */
const toSource = (text: string, asList: boolean) => (asList ? text.match(/[^\n]*\n|[^\n]+$/g) || [] : text);

/** One line per cell around `at`: its index, type and first line, so the next edit can name the right cell. */
export function outlineCells(cells: any[], at: number): string {
  const from = Math.max(0, at - SPAN);
  const to = Math.min(cells.length, at + SPAN + 1);
  const rows = cells.slice(from, to).map((c, i) => {
    const first = sourceText(c?.source).split('\n').find((l) => l.trim()) ?? '';
    return `[${from + i}] ${c?.cell_type}: ${first.trim().slice(0, 70)}`;
  });
  return (from ? '…\n' : '') + rows.join('\n') + (to < cells.length ? '\n…' : '');
}

/** nbformat 4.5 and later require a unique id on every cell. */
const usesIds = (nb: any) =>
  nb.nbformat > 4 || (nb.nbformat === 4 && nb.nbformat_minor >= 5) || nb.cells.some((c: any) => typeof c?.id === 'string');

function newId(cells: any[]): string {
  const taken = new Set(cells.map((c) => c?.id));
  let id: string;
  // getRandomValues also works on pages that are not a secure context, where randomUUID is missing.
  do id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
  while (taken.has(id));
  return id;
}

/** A new cell with its keys in the order Jupyter writes them. */
function makeCell(nb: any, type: string, source: string | string[]) {
  const cell: Record<string, unknown> = { cell_type: type };
  if (type === 'code') cell.execution_count = null;
  if (usesIds(nb)) cell.id = newId(nb.cells);
  cell.metadata = {};
  if (type === 'code') cell.outputs = [];
  cell.source = source;
  return cell;
}

/** JSON text with the original file's indentation, final line break and line endings. */
function serialize(nb: unknown, original: string): string {
  const indent = original.includes('\n') ? (/^\{\r?\n([ \t]+)"/.exec(original)?.[1] ?? 1) : undefined;
  const text = JSON.stringify(nb, null, indent) + (original.endsWith('\n') ? '\n' : '');
  return original.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text;
}

export function notebookEditTool({ self, guard }: ToolContext): ToolSpec {
  return {
    name: 'notebook_edit',
    kind: 'edit',
    description:
      'Edit one cell of a Jupyter notebook (.ipynb): op insert, replace or delete, at a 0-based cell index or a cell_id. Other cells, outputs and metadata are kept. Replacing a code cell clears its outputs.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        op: { type: 'string', enum: OPS },
        index: { type: 'number', description: '0-based cell position; insert puts the new cell there.' },
        cell_id: { type: 'string', description: 'Cell id instead of index; insert goes after that cell.' },
        cell_type: { type: 'string', enum: TYPES, description: 'For insert (default code), or to change a cell type.' },
        source: { type: 'string', description: 'The whole cell text, for insert and replace.' },
      },
      required: ['path', 'op'],
    },
    run: async (input: any = {}, agent?: any) => {
      const p = normPath(input.path);
      if (!/\.ipynb$/i.test(p)) throw new Error('notebook_edit: path must be a .ipynb notebook.');
      const op = String(input.op || '');
      if (!OPS.includes(op)) throw new Error('notebook_edit: op must be insert, replace or delete.');
      const type = input.cell_type;
      if (type != null && !TYPES.includes(type)) throw new Error('notebook_edit: cell_type must be code, markdown or raw.');
      if (op !== 'delete' && typeof input.source !== 'string')
        throw new Error('notebook_edit: source is required for insert and replace.');
      guard(p);
      const before = await self.ws.read(p);
      let nb: any;
      try {
        nb = JSON.parse(before);
      } catch (e) {
        throw new Error(`notebook_edit: ${p} is not valid JSON (${e.message}).`);
      }
      if (!nb || typeof nb !== 'object' || !Array.isArray(nb.cells))
        throw new Error(`notebook_edit: ${p} has no "cells" list, so it is not a Jupyter notebook.`);
      const cells: any[] = nb.cells;
      let at: number;
      if (typeof input.cell_id === 'string' && input.cell_id) {
        at = cells.findIndex((c) => c?.id === input.cell_id);
        if (at < 0) throw new Error(`notebook_edit: no cell has id ${input.cell_id}.\n${outlineCells(cells, 0)}`);
        if (op === 'insert') at++;
      } else {
        at = Number(input.index);
        const max = op === 'insert' ? cells.length : cells.length - 1;
        if (!Number.isInteger(at) || at < 0 || at > max) {
          const range = max < 0 ? 'the notebook has no cells' : `index must be 0-${max}`;
          throw new Error(`notebook_edit: ${range} for ${op}.${cells.length ? '\n' + outlineCells(cells, Math.min(Math.max(0, at || 0), cells.length - 1)) : ''}`);
        }
      }
      const asList = !cells.length || cells.some((c) => Array.isArray(c?.source));
      let verb: string;
      if (op === 'delete') {
        cells.splice(at, 1);
        verb = 'Deleted';
      } else if (op === 'insert') {
        cells.splice(at, 0, makeCell(nb, type || 'code', toSource(input.source, asList)));
        verb = 'Inserted';
      } else {
        const cell = cells[at];
        const to = type || cell.cell_type;
        if (to === 'code') {
          cell.execution_count = null;
          cell.outputs = [];
        } else {
          delete cell.execution_count;
          delete cell.outputs;
        }
        cell.cell_type = to;
        cell.source = toSource(input.source, Array.isArray(cell.source) || (cell.source == null && asList));
        verb = 'Replaced';
      }
      const after = serialize(nb, before);
      if (after === before) throw new Error(`notebook_edit: the edit leaves ${p} unchanged. Nothing was written.`);
      await self.gate(agent, { tool: 'notebook_edit', path: p, before, after });
      self.checkAbort();
      await self.ws.write(p, after);
      const st = diffStats(before, after);
      const count = `${cells.length} cell${cells.length === 1 ? '' : 's'}`;
      const view = cells.length ? '\n' + outlineCells(cells, Math.min(at, cells.length - 1)) : '';
      return {
        output: `${verb} cell ${at} in ${p} (+${st.add} −${st.del}); the notebook has ${count}.${view}`,
        diff: { path: p, before, after },
      };
    },
  };
}
