import { loadConfig } from './config.js';
import { createRunner } from './server.js';

try {
  process.loadEnvFile('.env');
} catch {
  // no .env file, rely on the process environment
}

const config = loadConfig();
const runner = createRunner(config);

const sweep = () =>
  runner.manager
    .sweep()
    .then((removed) => removed.length && console.log(`Removed ${removed.length} unused project folder(s)`))
    .catch((error) => console.error('Cleanup failed:', error));

sweep();
setInterval(sweep, 24 * 60 * 60 * 1000).unref();

runner.server.listen(config.port, () => {
  console.log(`Sandbox runner (${config.driver} driver) listening on http://localhost:${config.port}`);
  console.log(`Previews: ${config.previewScheme}://<id>-<port>.${config.previewDomain}`);

  if (config.driver === 'process') {
    console.log('WARNING: the process driver has no isolation. Development only.');
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await runner.close();
    process.exit(0);
  });
}
