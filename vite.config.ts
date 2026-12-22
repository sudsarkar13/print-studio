import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { printerBridge } from './server/printer-bridge.ts';

export default defineConfig({
  plugins: [react(), printerBridge()],
  // The printer must only be reachable from this computer, so never listen on the network.
  server: { host: 'localhost', port: 5180, strictPort: true },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
