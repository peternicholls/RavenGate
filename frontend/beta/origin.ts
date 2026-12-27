// The selected test stack must be one of the two isolated loopback installs.
// Never take a hostname or an account file path from the environment.
export const hostedRehearsal = process.env.BETA_HOST_REHEARSAL === '1';
export const site = hostedRehearsal ? 'https://127.0.0.1:9543' : 'https://localhost:9443';
export const mailbox = hostedRehearsal ? 'http://127.0.0.1:8125' : 'http://127.0.0.1:8025';
const root = new URL(hostedRehearsal ? '../../.artifacts/beta-host-rehearsal/' : '../../.artifacts/beta-runtime/', import.meta.url);
export const accountFile = new URL('accounts.json', root);
export const smokeFile = new URL('smoke-credentials.json', root);
