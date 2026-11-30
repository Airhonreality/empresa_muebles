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
    // DT-12: scripts/ son utilidades de un solo uso (migraciones, siembras, ajustes de imágenes) que no
    // forman parte del producto. Se excluyen SOLO estas reglas, por archivo, con justificación:
    // - *.js de scripts/: CommonJS con require() heredado de cuando se corrían con node directo.
    //   Se reescribirían como ESM si alguno vuelve a usarse; hoy su costo supera su beneficio.
    // - any en estos archivos: las respuestas de la API de Notion y de sharp llegan sin tipo y los
    //   scripts las leen de forma libre. Tiparlas no aporta nada a un script que ya corrió.
    // Cualquier otra regla sigue activa en estos archivos.
    files: ["scripts/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    files: [
      "scripts/dedupe-portfolio.ts",
      "scripts/fix-orientation-r2.ts",
      "scripts/seed-notion.ts",
      "scripts/test-middleware.ts",
      "scripts/ultimate-fix.ts",
    ],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
];

export default eslintConfig;