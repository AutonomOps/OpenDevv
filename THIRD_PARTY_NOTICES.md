# Third-party notices

OpenDevv's license covers the project code supplied under those terms.
Dependencies, icons, typefaces, data, names and logos retain their respective
licenses and ownership. Use the root lockfile to identify installed versions.
Retain the following notices when redistributing an eligible build.

| Component | Notice location in the generated renderer |
| --- | --- |
| React and React DOM | `vendor/react.LICENSE` and `vendor/react-dom.LICENSE` |
| Fontsource typefaces and Animate.css | Individual `.LICENSE` files in `vendor/fonts/` |
| Phosphor icons | `vendor/licenses/phosphor.txt` |
| Lucide and Feather | `design-system/assets/icons/LICENSE.txt` |
| Three.js, meshoptimizer, Draco and glTF Validator | `vendor/licenses/three.txt`, `meshoptimizer.md`, `Draco.md`, `gltf-validator.txt` and `gltf-validator-notices.txt` |
| TypeScript and Acorn | `vendor/licenses/typescript.txt`, `typescript-notices.txt` and `acorn.txt` |
| Mermaid and world-atlas | `vendor/licenses/mermaid.txt` and `world-atlas.txt` |
| HTML to Image, JSZip and PptxGenJS | `vendor/licenses/html-to-image.txt`, `jszip.md` and `pptxgenjs.txt` |

The web build places these files in `apps/web/dist`. Desktop builds copy that
tree into their renderer resources. Preserve Electron and Chromium notices
with the application. Keep any additional bundled notices and review new
assets individually before wider distribution. This list describes where to
find the included notices. It does not grant permission to use third-party
trademarks or certify the redistribution rights of every external catalog.

## Vendor marks on MCP server tiles

The MCP page and the 3D gallery draw a vendor mark on 20 of the 51 MCP server
tiles (`packages/visuals/assets/3d/opendevv-gl-mcp.js`, marks from
`packages/visuals/assets/logos/`). The other tiles show a monogram. The marks
are trademarks of their owners and are shown only to identify each server. A
listing does not mean the owner endorses OpenDevv.

| Marks | Source | Licence of the SVG files |
| --- | --- | --- |
| Cloudflare, Docker, Figma, GitHub, GitLab, Google Chrome, Hugging Face, Kubernetes, Linear, MongoDB, Notion, PostgreSQL, Redis, Sentry, Stripe, Supabase, Vercel | Simple Icons, https://github.com/simple-icons/simple-icons | CC0-1.0 |
| Playwright, Slack | Devicon, https://github.com/devicons/devicon | MIT |
| Health Vietnam | The publisher's site, https://healthvietnam.com/assets/images/favicons/favicon.svg | No separate licence stated; the publisher asked for the listing in issue #4 |

## Working methods

The working methods in `packages/skills/src/methods.ts` follow the ideas of two
MIT-licensed projects. Their text is written for OpenDevv and includes none of
the projects' own files. Neither project endorses OpenDevv.

| Methods | Project | Licence |
| --- | --- | --- |
| Systematic debugging, Design, plan, test first | Superpowers by Jesse Vincent, https://github.com/obra/superpowers | MIT |
| Phased build | GSD Core by Open GSD, https://github.com/open-gsd/gsd-core | MIT |
