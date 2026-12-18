/**
 * packages/harness/src/tools/image.ts
 *
 * view_image: look at a PNG, JPEG, GIF or WebP file from the project, such as a screenshot, a mockup or an icon. The
 * desktop app or the companion reads the bytes (runtime/host/files.mjs) and the model client sends them as an image
 * part beside the tool result (providers/src/clients). A browser session cannot read binary project files, so there
 * the tool says so instead. Images over 3.5 MiB are refused: the model APIs take about 5 MB of base64 per image.
 */
import type { Engine } from '../Engine';
import type { ImageFile } from '../../../runtime/host/bridge';
import { MAX_IMAGE_BYTES } from '../../../providers/src/clients/toolCalls';
import { normPath } from '../../../workspaces/src/paths';
import { nativeProject, type NativeProject } from '../../../workspaces/src/sources';
import type { ToolSpec } from '../registry';

/** Largest image, in bytes, that view_image passes on: every tool image has this cap, and the host enforces it too. */
export { MAX_IMAGE_BYTES };
const MAX_BASE64 = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
const TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

/** The answer in a session without the desktop app or the companion. */
export const NO_IMAGE_HOST =
  'view_image needs the OpenDevv desktop app or the companion; this browser session cannot read image files. Ask the user to describe the image instead.';

/** The image method of the native bridge. Hosts released before view_image lack it. */
type ImageBridge = NativeProject['bridge'] & { readImage?(root: string, path: string): Promise<ImageFile> };

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function viewImageTool(self: Engine): ToolSpec {
  return {
    name: 'view_image',
    kind: 'read',
    readOnly: true,
    description:
      'Look at an image file in the project, such as a screenshot, a mockup, an icon or a chart: PNG, JPEG, GIF or WebP, up to 3.5 MiB. The image comes back with the result. Read SVG files with read_file.',
    input_schema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'The image file, relative to the project root.' } },
      required: ['path'],
    },
    run: async ({ path }: any = {}) => {
      const p = normPath(path);
      if (!p) throw new Error('Provide the path of the image to view.');
      if (/\.svg$/i.test(p)) throw new Error('SVG files are text. Read them with read_file.');
      const project = nativeProject(self.ws);
      const bridge = project?.bridge as ImageBridge | undefined;
      if (!project || self.native !== project.bridge || !bridge?.readImage) return NO_IMAGE_HOST;
      const img = await bridge.readImage(project.root, p);
      self.checkAbort();
      // The host checks the type and the size; a host that does not is refused here too.
      if (!TYPES.has(img?.mime) || typeof img.data !== 'string' || img.data.length > MAX_BASE64)
        throw new Error('The host returned something other than a PNG, JPEG, GIF or WebP image up to 3.5 MiB.');
      const bytes = Number(img.bytes) || Math.floor((img.data.length * 3) / 4);
      return {
        output: `${p}: ${img.mime.slice(6).toUpperCase()} image, ${size(bytes)}.`,
        images: [{ mime: img.mime, data: img.data }],
        meta: { mime: img.mime, bytes },
      };
    },
  };
}
