import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function withExtension(path) {
    for (const p of [path, `${path}.ts`, `${path}.tsx`, join(path, "index.ts")]) {
        if (existsSync(p) && !p.endsWith("/")) return p;
    }
    return null;
}

// A test can import a fresh copy of a module with `import("../lib/x.ts?case=1")`. The query is passed
// on to that module's own app imports, so they're fresh copies too (module state isn't shared).
function inheritedQuery(parentURL) {
    return parentURL?.startsWith("file:") ? new URL(parentURL).search : "";
}

export async function resolve(specifier, context, next) {
    // next's subpath files have no package "exports", so Node needs the .js (e.g. lib/free-preview.ts)
    if (specifier === "next/server") return next("next/server.js", context);
    if (specifier.startsWith("@/")) {
        const found = withExtension(join(ROOT, specifier.slice(2)));
        if (found) return { url: pathToFileURL(found).href + inheritedQuery(context.parentURL), shortCircuit: true };
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
        const found = withExtension(join(dirname(fileURLToPath(context.parentURL)), specifier));
        if (found) return { url: pathToFileURL(found).href + inheritedQuery(context.parentURL), shortCircuit: true };
    }
    return next(specifier, context);
}
