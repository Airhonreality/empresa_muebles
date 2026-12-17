import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";
import { globalIgnores } from "eslint/config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".history/**",
    // Salidas generadas por Playwright (reporte HTML con JS minificado y estado de sesión de pruebas).
    "playwright-report/**",
    "test-results/**",
    ".playwright/**",
    // Caché de Vite/Playwright con bundles minificados (generado en cada corrida de pruebas de componentes).
    // Solo el caché: playwright/index.html y playwright/index.tsx son fuente y siguen en lint.
    "playwright/.cache/**",
    "coverage/**",
    ".vercel/**",
  ]),
  {
    // Contrato de reactividad (M-07): ninguna pantalla lee el store fuera de
    // useDataStore(). getDataStore() no re-renderiza a quien lo llama, así que
    // usarlo en app/ reintroduce el bug de "mutar y no se refleja" (POC-10).
    files: ["app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{
          name: "@/lib/data",
          importNames: ["getDataStore"],
          message: "Usá useDataStore() (hook reactivo) en vez de getDataStore() dentro de app/. Ver arnes/lineas/ola7/tecnico/m07_capa_reactividad.md.",
        }],
      }],
    },
  },
  {
    // Scripts operativos de un solo uso (migraciones de datos, diagnósticos, utilidades Notion).
    // Son CommonJS a propósito (se ejecutan con node directo) y no forman parte de la app.
    // Se relajan solo estas tres reglas, en esta carpeta. Registrado como deuda en
    // arnes/planes/deuda_tecnica_2026-11-30.md.
    files: ["scripts/**/*.{ts,js}", "tools/**/*.{ts,js}"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "prefer-const": "warn",
    },
  },
];

export default eslintConfig;