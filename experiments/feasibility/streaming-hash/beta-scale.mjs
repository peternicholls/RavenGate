/** Measure the actual deployed beta worker with a sparse synthetic source. No transfer or recipient. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, open, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '../../../frontend/node_modules/playwright/index.mjs';

const count = Number(process.env.BETA_HASH_GIB ?? 1);
if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error('Choose a test size between 1 and 100 GiB.');
const directory = await mkdtemp(join(tmpdir(), 'ravengate-hash-'));
const size = count * 1024 ** 3 + 37;
const path = join(directory, 'beta-sparse.iso');
const workers = await readdir(new URL('../../../frontend/build/_app/immutable/workers/', import.meta.url));
const workerFile = workers.find((name) => /^hash\.worker-[\w-]+\.js$/.test(name));
if (!workerFile) throw new Error('Build the beta first.');
let browser;
try {
	const handle = await open(path, 'wx', 0o600);
	try {
		await handle.truncate(64 * 1024 ** 2);
		assert.ok((await handle.stat()).blocks < 2000, 'A sparse filesystem is required.');
		await handle.truncate(size);
		assert.ok((await handle.stat()).blocks < 2000, 'The source must be sparse.');
	} finally { await handle.close(); }
	browser = await chromium.launch({ channel: 'chrome', headless: true });
	const page = await browser.newPage({ ignoreHTTPSErrors: true });
	await page.goto('https://localhost:9443/');
	await page.evaluate(() => {
		const input = document.createElement('input');
		input.type = 'file';
		input.id = 'synthetic-test-file';
		document.body.append(input);
	});
	await page.locator('#synthetic-test-file').setInputFiles(path);
	page.on('console', (m) => { if (m.text().startsWith('GiB processed ')) console.error(m.text()); });
	const result = await page.evaluate(async ({ workerFile, size }) => {
		const file = document.querySelector('#synthetic-test-file').files[0];
		if (file.size !== size) throw new Error('Wrong input size.');
		const worker = new Worker('/_app/immutable/workers/' + workerFile, { type: 'module' });
		const start = performance.now(), delays = [];
		let previous = start, lastBytes = 0, steps = 0;
		return await new Promise((resolve, reject) => {
			const probe = setInterval(() => {
				const now = performance.now();
				delays.push(Math.max(0, now - previous - 20));
				previous = now;
			}, 20);
			const stop = () => { clearInterval(probe); worker.terminate(); };
			worker.onerror = () => { stop(); reject(new Error('Worker error')); };
			worker.onmessage = ({ data }) => {
				if (data.type === 'progress') {
					if (data.bytes <= lastBytes || data.bytes - lastBytes > 4 * 1024 ** 2) {
						stop(); reject(new Error('Invalid slice size')); return;
					}
					lastBytes = data.bytes;
					steps++;
					if (lastBytes % (5 * 1024 ** 3) === 0) console.log('GiB processed ' + lastBytes / 1024 ** 3);
					return;
				}
				stop();
				if (data.type !== 'done' || lastBytes !== file.size) { reject(new Error('Incomplete worker run')); return; }
				delays.sort((a, b) => a - b);
				resolve({ digest: data.digest, bytes: lastBytes, steps, elapsedMs: Math.round(performance.now() - start),
					samples: delays.length, uiP95Ms: delays[Math.floor((delays.length - 1) * .95)] ?? null,
					uiMaxMs: delays.at(-1) ?? null });
			};
			worker.postMessage(file);
		});
	}, { workerFile, size });
	const expected = createHash('sha256'), block = Buffer.alloc(4 * 1024 ** 2);
	for (let left = size; left > 0; left -= block.length) expected.update(block.subarray(0, Math.min(left, block.length)));
	assert.equal(result.digest, expected.digest('hex'));
	console.log(JSON.stringify({ browser: browser.version(), test: 'hash-only', workerFile, ...result, matchesOpenSSL: true }, null, 2));
} finally {
	await browser?.close();
	await rm(directory, { recursive: true, force: true });
}
