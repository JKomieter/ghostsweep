// Every send path goes through the gate: nothing but lib/email/gate.ts may talk to the email provider.
// (ESLint enforces the same in the editor; this catches files ESLint ignores, like scripts and Deno code.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ALLOWED = new Set(["lib/email/gate.ts"]);
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "tests", "public", "casa-evidence", "out", "build"]);
const PROVIDER = [
    /from\s+["']resend["']/,
    /require\(\s*["']resend["']\s*\)/,
    /new\s+Resend\s*\(/,
    /api\.resend\.com/,
    /api\.(sendgrid|postmarkapp|mailgun)\./,
    /nodemailer/,
];

function* files(dir) {
    for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) yield* files(path);
        else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name)) yield path;
    }
}

test("only lib/email/gate.ts talks to the email provider", () => {
    const offenders = [];
    for (const path of files(ROOT)) {
        const rel = relative(ROOT, path);
        if (ALLOWED.has(rel)) continue;
        const src = readFileSync(path, "utf8");
        for (const re of PROVIDER) if (re.test(src)) offenders.push(`${rel} (${re})`);
    }
    assert.deepEqual(offenders, [], `Send email through sendEmail() from @/lib/email/gate instead:\n${offenders.join("\n")}`);
});
