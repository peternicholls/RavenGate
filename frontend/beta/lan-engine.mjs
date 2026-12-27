import { chromium, firefox } from 'playwright';
import { X509Certificate, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Scoped to two disposable test processes. The runner verifies the local
// certificate and hostname first. Never turn off general HTTPS verification.
export const engine = process.env.BETA_LAN_BROWSER === 'chromium' ? chromium : firefox;
function options() {
	if (engine !== chromium) return {};
	const cert = new X509Certificate(readFileSync('/trial/server.pem'));
	const key = cert.publicKey.export({ type: 'spki', format: 'der' });
	const pin = createHash('sha256').update(key).digest('base64');
	return { args: ['--ignore-certificate-errors-spki-list=' + pin] };
}
export const launchOptions = options();
