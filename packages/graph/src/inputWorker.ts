import { parseFile } from './parse';

// Each request is confined to one path. The worker has no workspace handles,
// credentials, cache connection or way to request another file.
self.onmessage = ({ data }: MessageEvent<{ id: number; path: string; text: string }>) => {
  self.postMessage({ id: data.id, facts: parseFile(data.path, data.text) });
};
