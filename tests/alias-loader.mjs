// Lets `node --test` load the app's TypeScript: maps "@/x" to "<root>/x(.ts|.tsx|/index.ts)" and adds
// the extension to relative imports. Node runs the TypeScript itself (type stripping).
import { register } from "node:module";
register("./alias-hooks.mjs", import.meta.url);
