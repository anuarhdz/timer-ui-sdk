import { defineConfig, lazyPlugins } from "vite-plus"

import { tanstackStart } from "@tanstack/react-start/plugin/vite"

import base, { baseIgnorePatterns } from "@askhalley/oxfmt-config"
import cloudflareLint from "@cloudflare/oxlint-config/vite-plus"
import { cloudflare } from "@cloudflare/vite-plugin"
import viteReact from "@vitejs/plugin-react"

const config = defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ...base,
    ignorePatterns: [...baseIgnorePatterns, "**/.vite-hooks/**"],
  },
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [
      ...cloudflareLint.ignorePatterns,
      ...baseIgnorePatterns,
      "**/.vite-hooks/**",
    ],
    plugins: ["react", "jsx-a11y", "typescript", "unicorn", "oxc"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "jsx-a11y/prefer-tag-over-role": "off",
      "react-hooks/exhaustive-deps": "warn",
      "no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "react/only-export-components": "allow",
    },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    env: { TZ: "America/New_York" },
  },
  resolve: { tsconfigPaths: true },
  plugins: lazyPlugins(() => [
    // Tests run in jsdom, not in the Workers runtime.
    !process.env.VITEST && cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart(),
    viteReact(),
  ]),
})

export default config
