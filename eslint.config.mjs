// eslint-config-next@16.2.6 ya exporta flat config nativo para ESLint 9
// (arrays con referencias reales a plugins, no config legacy por nombre).
// FlatCompat.extends() está pensado para puentear configs legacy: al pasar
// un config ya-flat por ese pipeline, el validador legacy tropieza con las
// referencias a plugins y, al intentar formatear el error, revienta con
// "Converting circular structure to JSON" (eslint-plugin-react se
// autorreferencia en configs.recommended.plugins.react). Se importan los
// arrays flat directamente para evitar ese pipeline.
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // Convención del proyecto: parámetros requeridos por una firma externa
      // (ej. useActionState(prevState, formData)) pero no usados se prefijan
      // con "_" en vez de silenciarse línea por línea.
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
    },
  },
];

export default eslintConfig;
