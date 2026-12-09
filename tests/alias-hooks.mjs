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

export async function resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) {
        const found = withExtension(join(ROOT, specifier.slice(2)));
        if (found) return { url: pathToFileURL(found).href, shortCircuit: true };
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
        const found = withExtension(join(dirname(fileURLToPath(context.parentURL)), specifier));
        if (found) return { url: pathToFileURL(found).href, shortCircuit: true };
    }
    return next(specifier, context);
}
