import { analyze } from './graph';
import type { IndexInput, IndexResult } from './indexer';
import { fileReferences } from './selection';

self.onmessage = async ({ data }: MessageEvent<IndexInput>) => {
  try {
    const analysis = analyze(data.name, data.files);
    const refs = await fileReferences(data);
    self.postMessage({ analysis, refs } satisfies IndexResult);
  } catch {
    // Source, project metadata and internal parser errors stay inside the worker.
    self.postMessage(null);
  }
};
