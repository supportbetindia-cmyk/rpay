import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Architecture rules (ARCHITECTURE.md section 2). In flat config a later
// no-restricted-imports replaces an earlier one, so each block lists everything it needs.
const moduleInternals = {
  group: ["@/modules/*/*"],
  message: "Import other modules through their index.ts (`@/modules/<name>`).",
};
const frameworksAndVendors = {
  group: [
    "next",
    "next/*",
    "react",
    "react-dom",
    "react/*",
    "@prisma/*",
    "@/generated/*",
    "ioredis",
    "better-auth",
    "better-auth/*",
    "resend",
    "pino",
    "@/lib/*",
  ],
  message:
    "domain/application/core stay framework-free: depend on a port and implement it in infrastructure.",
};
const outerLayers = {
  group: ["**/infrastructure/*", "**/presentation/*"],
  message: "Inner layers never import infrastructure or presentation.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    // Don't parse generated code when following imports: it can't be part of our cycles,
    // and the Prisma client alone made no-cycle take over a minute.
    settings: { "import/ignore": ["src[\\\\/]generated[\\\\/]", "node_modules"] },
    rules: {
      "import/no-cycle": ["error", { ignoreExternal: true }],
      "no-restricted-imports": ["error", { patterns: [moduleInternals] }],
    },
  },
  {
    files: ["src/core/**", "src/modules/*/application/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [moduleInternals, frameworksAndVendors, outerLayers] },
      ],
    },
  },
  {
    files: ["src/modules/*/domain/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            moduleInternals,
            frameworksAndVendors,
            {
              group: [...outerLayers.group, "**/application/*"],
              message: "domain depends on nothing but src/core.",
            },
          ],
        },
      ],
    },
  },
  {
    // Integration tests wire real modules to the test-branch client themselves (each module's
    // index.ts is bound to the dev database), so they may reach into module internals.
    files: ["src/**/*.int.test.ts"],
    rules: { "no-restricted-imports": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
  ]),
]);

export default eslintConfig;
