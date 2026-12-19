// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn'
    },
  },

  // ─────────────────────────────────────────────────────────────────────
  // Fronteras de arquitectura
  //
  // Sin esto, las fases siguientes se deshacen solas: basta con que alguien
  // añada un import cómodo para que la separación desaparezca, y en una
  // revisión de código eso no se ve. El linter sí lo ve.
  //
  // Se usa `no-restricted-imports`, de ESLint, en lugar de
  // `eslint-plugin-boundaries`: con el plugin no conseguí que marcara una
  // violación deliberada, y una frontera que no se puede demostrar que falla
  // es peor que ninguna, porque da una seguridad que no existe. Esto es más
  // tosco y se verifica en segundos.
  // ─────────────────────────────────────────────────────────────────────
  {
    // `shared/` son contratos: no pueden depender de nadie. Es lo que hace que
    // un puerto sea un puerto. Si `StoragePort` importara el adaptador de
    // Cloudinary, la inversión de dependencias sería decorativa.
    files: ['src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/infrastructure/**',
                '@infra/**',
                '**/core/**',
                '@core/**',
                '../../*/**',
              ],
              message:
                'shared/ no puede depender de nada: son contratos. Si un puerto necesita algo de fuera, es que no es un puerto.',
            },
          ],
        },
      ],
    },
  },
  {
    // Un módulo de dominio pide el puerto, no el adaptador.
    files: ['src/**/*.ts'],
    ignores: [
      'src/shared/**',
      'src/infrastructure/**',
      // Los `*.module.ts` son los puntos de composición: es ahí donde se
      // declara qué implementación resuelve cada puerto
      // (`{ provide: StoragePort, useClass: CloudinaryStorageAdapter }`), así
      // que son el único sitio donde importar de `infrastructure/` es
      // correcto. Incluye `app.module.ts`, que registra
      // `InfrastructureModule`, y el `.module.ts` de cada módulo con capas
      // propias, como `contacto` y `mayoristas`.
      //
      // Lo que la regla sigue impidiendo, que es lo que importa: que un
      // controlador o un caso de uso inyecten el adaptador en vez del puerto.
      'src/**/*.module.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/infrastructure/**', '@infra/**'],
              message:
                'No importes de infrastructure/: inyecta el puerto de shared/ y deja que InfrastructureModule elija la implementación.',
            },
            {
              group: ['cloudinary', 'nodemailer'],
              message:
                'No uses Cloudinary ni Nodemailer directamente: usa StoragePort o MailerPort. El adaptador vive en infrastructure/.',
            },
          ],
        },
      ],
    },
  },
);
