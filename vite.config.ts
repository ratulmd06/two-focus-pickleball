import vinext from 'vinext';
import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { sites } from './scripts/sites-vite-plugin';

export default defineConfig({
  plugins: [
    vinext(),
    // Stands in for the hosted sign-in while developing on localhost.
    sites(),
    cloudflare({
      viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
      inspectorPort: false,
      config: {
        main: './worker/index.ts',
        compatibility_flags: ['nodejs_compat'],
        d1_databases: [
          {
            binding: 'DB',
            database_name: 'two-focus-local',
            database_id: '00000000-0000-4000-8000-000000000000',
          },
        ],
      },
    }),
  ],
});
