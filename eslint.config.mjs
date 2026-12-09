import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Every email goes through lib/email/gate.ts (opt-outs, suppression, frequency cap). Nothing else
  // may talk to the email provider. tests/email-gate.no-direct-sends.test.mjs checks the same thing.
  {
    files: ["**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: ["lib/email/gate.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{ name: "resend", message: "Send email with sendEmail() from @/lib/email/gate, never the provider directly." }],
      }],
      "no-restricted-syntax": ["error", {
        selector: "Literal[value=/api\\.resend\\.com/]",
        message: "Send email with sendEmail() from @/lib/email/gate, never the provider directly.",
      }, {
        selector: "TemplateElement[value.raw=/api\\.resend\\.com/]",
        message: "Send email with sendEmail() from @/lib/email/gate, never the provider directly.",
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Supabase Edge Functions run on Deno, not Next.js
    "supabase/functions/**",
  ]),
]);

export default eslintConfig;
