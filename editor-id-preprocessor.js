// @ts-nocheck
import { parse } from 'svelte/compiler';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

// The editor's identity layer. In ONE loop over each file's modern AST the
// preprocessor:
//   1. assigns every template element a STABLE id — its file's key plus its
//      ordinal in that file's template, so the same source element always gets
//      the same id,
//   2. injects it into the markup as a single attribute `data-ref="<id>"`,
//   3. stores the SAME id as an extra `id` field on the corresponding AST node
//      and writes that annotated Root to `.svelte-kit/__ah_ast__/<file>.json`.
// The built DOM and the shipped AST therefore agree on every element id — the
// desk locates a clicked node by matching `data-ref` against the AST's `id`.
//
// THE ID MUST NOT BE RANDOM. A file is preprocessed MORE THAN ONCE per build —
// Vite runs a client and a server environment, and SvelteKit prerenders the
// pages from the server output — and every pass starts from the original
// source, so a per-pass random id gives each pass its own ids. The AST file on
// disk then carries the LAST pass's ids, which is fine only while the served
// DOM is client-rendered from that same pass. With `ssr = true` the served
// HTML is stamped by the server pass, so its refs matched no AST node at all:
// in the desk every element of such an app was dimmed as foreign, hovered
// (unknown refs are treated permissively) and refused a click, and the
// Navigator could select nothing. Deriving the id from the file and the
// element's position makes the passes agree by construction, whichever pass
// produced the HTML, the JS bundle or the AST.
//
// `RegularElement`, `SvelteElement`, and component usages
// (`Component`/`SvelteComponent`) all get a DOM `data-ref`. Stamping a usage is
// the PER-INSTANCE edit model: the id flows through the component's
// `...restProps` (and bits-ui `mergeProps`) onto the rendered root, so clicking
// a rendered element selects the USAGE in the parent file — each instance of a
// shared component (e.g. three `<Field>`s in a form) gets its own ref, and an
// edit changes only that instance. Deep-editing the shared component source is
// available from the panel ("edit this component everywhere", routed to the
// agent), which has full file access + the file/line of the usage.
//
// The `id`/`line` fields are annotation-only: the backend strips them before
// its AST-CAS compare, and the vendored print() ignores them.

// Position/formatting metadata never used by the editor (the desk reads
// node.start/end/line/id only) and never read by print() — verified
// byte-identical output with these keys absent. Stripping them at write time
// shrinks the AST the desk downloads/round-trips by ~45% (372KB → 205KB on a
// real app). write_engine.mjs mirrors the same strip on its fresh re-parse so
// the CAS comparison stays content-only.
const POSITION_KEYS = new Set(['loc', 'name_loc', 'column', 'character']);

function stripPositions(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
        for (const c of node) stripPositions(c);
        return;
    }
    for (const k of POSITION_KEYS) delete node[k];
    for (const v of Object.values(node)) {
        if (v && typeof v === 'object') stripPositions(v);
    }
}

const DOM_STAMP_TYPES = new Set([
    'RegularElement', 'SvelteElement', 'Component', 'SvelteComponent'
]);

// Mirrors write_engine.mjs — every node kind the editor can ever locate.
const AST_ID_TYPES = new Set([
    'RegularElement', 'Component', 'SvelteElement', 'SvelteComponent',
    'SvelteHead', 'SvelteBody', 'SvelteWindow', 'SvelteDocument', 'SvelteBoundary',
    'SvelteSelf', 'SvelteFragment', 'TitleElement', 'SlotElement'
]);

// One key per source file: a ref must be unique across the app's files because
// the desk's ref→file map is app-wide, and it must be identical in every
// preprocess pass of the same file (see the header). Ten hex chars of the
// app-relative path is plenty for the hundreds of files an app has.
function fileKey(relativePath) {
    return createHash('sha1').update(relativePath).digest('hex').slice(0, 10);
}

// Recurses only the TEMPLATE tree (fragments + block bodies). Never descends
// into instance/module/css/js, so JS/CSS nodes are never visited or stamped.
function walkTemplate(node, cb) {
    if (!node || typeof node !== 'object') return;
    if (typeof node.type === 'string') cb(node);
    // Fragments carry their children on `.nodes`; elements/blocks on
    // `.fragment.nodes`.
    const kids = node.fragment ? node.fragment.nodes : node.nodes;
    if (kids) for (const k of kids) walkTemplate(k, cb);
    for (const key of ['body', 'consequent', 'alternate', 'pending', 'then', 'catch', 'fallback']) {
        const v = node[key];
        if (v) walkTemplate(v, cb);
    }
}

export function injectSourceLocations() {
    return {
        name: 'apphandle-source-location-injector',
        markup({ content, filename = '' }) {
            // Fast bailouts
            if (!filename || filename.includes('node_modules') || !content.includes('<')) {
                return;
            }

            let ast;
            try {
                ast = parse(content, { filename, modern: true });
            } catch {
                return; // Skip syntax mid-edit
            }

            const root = ast.fragment;
            if (!root) return;

            const relativePath = path.relative(process.cwd(), filename).replace(/\\/g, '/');
            const key = fileKey(relativePath);
            const insertions = [];
            // Ordinal in this file's template: the element's slot in document
            // order. Stable for the same source, so every pass agrees.
            let slot = 0;

            walkTemplate(root, (node) => {
                if (!AST_ID_TYPES.has(node.type)) return;
                const attrs = node.attributes || [];

                // An id already in the markup wins (it can only come from an
                // earlier pass over the same content), so a second run never
                // stacks a second stamp. The slot still advances, keeping the
                // numbering identical across passes.
                let id = attrs.find((a) => a.name === 'data-ref')?.value?.[0]?.data;
                const fresh = !id;
                if (!id) id = `ref-${key}-${slot}`;
                slot += 1;
                node.id = id;
                // 1-based start line for agent source navigation (annotation
                // only; stripped by the backend CAS).
                node.line = content.slice(0, node.start).split('\n').length;

                if (fresh && DOM_STAMP_TYPES.has(node.type)) {
                    const pos = node.start + 1 + node.name.length;
                    insertions.push({ pos, attr: ` data-ref="${id}"` });
                }
            });

            // Emit the annotated AST for this file so the desk can locate by
            // id. Never throw: a missing AST only degrades this file to "ask
            // the agent" — it must not fail the build.
            try {
                const astDir = path.join(process.cwd(), '.svelte-kit', '__ah_ast__');
                mkdirSync(astDir, { recursive: true });
                const safe = encodeURIComponent(relativePath) + '.json';
                // Shrink before shipping: drop position metadata the desk and
                // the write engine never read (see POSITION_KEYS above).
                stripPositions(ast);
                writeFileSync(path.join(astDir, safe), JSON.stringify(ast), 'utf8');
            } catch (e) {
                console.error(`[editor-preprocessor] ast write failed for ${relativePath}: ${e.message}`);
            }

            if (insertions.length === 0) return;

            // Fast string assembly
            insertions.sort((a, b) => a.pos - b.pos);

            let result = '';
            let lastIndex = 0;
            for (let i = 0; i < insertions.length; i++) {
                const { pos, attr } = insertions[i];
                result += content.slice(lastIndex, pos) + attr;
                lastIndex = pos;
            }
            result += content.slice(lastIndex);

            return { code: result };
        }
    };
}
