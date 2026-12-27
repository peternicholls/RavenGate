import { engine, launchOptions } from './lan-engine.mjs';

// The server endpoint is passed privately through the runner's pipe.
const server = await engine.launchServer({ ...launchOptions, host: process.env.BETA_LAN_IP, port: 19333 });
process.stdout.write(JSON.stringify({ endpoint: server.wsEndpoint() }) + '\n');
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => { await server.close(); process.exit(0); });
}
