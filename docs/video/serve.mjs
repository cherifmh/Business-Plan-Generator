import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const server = await createServer({
  root,
  server: {
    host: '127.0.0.1',
    port: 4287,
    strictPort: true,
    watch: { ignored: ['**/.tmp-*/**', '**/docs/**'] },
  },
});
await server.listen();
server.printUrls();
