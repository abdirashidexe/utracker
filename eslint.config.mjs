// @ts-check
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  {
    // Mobile has its own ESLint config; skip build artifacts
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "apps/mobile/**",
    ],
  },
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
      // Allow require() in .js / .cjs files and in test helpers
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
