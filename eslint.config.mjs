import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // 2026-12-11: eslint-config-next 16.5 で React Compiler 系2ルールが
    // error 化し、既存画面のデータ取得・状態更新29箇所が該当した。
    // 脆弱性対応の依存更新と同時に UI の挙動を書き換えると回帰を切り分け
    // られないため、まずは warning として全件可視化し、画面単位で直して
    // から error に戻す（docs/security-fix-2026-12-11.md の残課題）。
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
