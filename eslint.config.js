import js from "@eslint/js";
import globals from "globals";
import jsx from "eslint-plugin-react";
export default [
  { ignores: ["dist/**", "public/**", "node_modules/**"] },
  {
    files: ["*.js", "*.jsx", "*.mjs"],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react: jsx },
    rules: {
      ...js.configs.recommended.rules,
      "react/jsx-uses-vars": "error",
      "react/jsx-uses-react": "error",
      "no-unused-vars": "warn",
      "no-empty": "off",
    },
  },
];
