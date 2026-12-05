import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Capas: domain <- application <- infrastructure / frontend (app, ui).
// El dominio no conoce ninguna otra capa y la aplicación no conoce la infraestructura.
const domain = ["src/modules/*/domain/**", "src/shared/domain/**"];
const application = ["src/modules/*/application/**", "src/shared/application/**"];
const infrastructure = ["src/modules/*/infrastructure/**", "src/shared/infrastructure/**"];
const frontend = ["src/app/**", "src/ui/**"];

// Un contexto no importa el dominio interno de otro contexto.
const contexts = ["catalogo", "ventas", "asistente"];
const crossContextZones = contexts.map((context) => ({
  target: [`src/modules/${context}/**`],
  from: contexts.filter((other) => other !== context).map((other) => `src/modules/${other}/domain/**`),
  message: "Un contexto no puede importar el dominio interno de otro contexto.",
}));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "import/no-restricted-paths": [
        "error",
        {
          zones: [
            {
              target: domain,
              from: [...application, ...infrastructure, ...frontend],
              message: "El dominio no puede importar de aplicación, infraestructura ni frontend.",
            },
            {
              target: application,
              from: [...infrastructure, ...frontend],
              message: "La aplicación no puede importar de infraestructura ni frontend.",
            },
            ...crossContextZones,
          ],
        },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
