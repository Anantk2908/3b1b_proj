import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { api } from './server/api.ts';

/** The API lives inside the dev server, so there is one command and one port. */
const studio = (): Plugin => ({
  name: 'studio-api',
  configureServer(server) { server.middlewares.use('/api', (req, res) => void api(req, res)); },
});

export default defineConfig({
  plugins: [react(), studio()],
  // Localhost only. Anyone who can reach this server can spend your OpenRouter credit.
  server: { port: 3000, host: 'localhost', watch: { ignored: ['**/data/**'] } },
  build: { target: 'es2023' },
});
