import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import app from './package.json' with { type: 'json' };

export default defineConfig({ plugins: [react()], define: { __APP_VERSION__: JSON.stringify(app.version) }, server: { port: 4610 } });
