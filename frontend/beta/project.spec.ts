import { test, expect } from '@playwright/test';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { startPair, compare, button, closePair, site } from './workspace';

test('a nested project stays private during setup and downloads as one checked ZIP', async ({ browser, browserName }) => {
	test.skip(browserName !== 'chromium', 'The project folder picker is a desktop Chromium feature.');
	const count = Number(process.env.BETA_PROJECT_FILES ?? 6);
	if (!Number.isInteger(count) || count < 6 || count > 1000) throw new Error('Choose 6–1,000 synthetic project files.');
	const operationTime = 12_000 + count * 300;
	test.setTimeout(100_000 + 2 * operationTime);
	const temp = await mkdtemp(join(tmpdir(), 'ravengate-project-'));
	const project = 'Test project';
	const members = ['Audio/Take 01.wav', 'Video/Rushes/Take 01.mov', 'Audio/Notes.txt', 'Video/Notes.txt', 'Mix archive.zip', 'Master.iso'];
	for (let i = members.length; i < count; i++) members.push('Takes/' + Math.floor(i / 100) + '/take-' + i + '.wav');
	const expected: Record<string, string> = {};
	let pair: Awaited<ReturnType<typeof startPair>> | undefined;
	try {
		for (const [index, name] of members.entries()) {
			const content = Buffer.from('Private project fixture ' + index);
			const file = join(temp, project, name);
			await mkdir(dirname(file), { recursive: true });
			await writeFile(file, content);
			expected[project + '/' + name] = createHash('sha256').update(content).digest('hex');
		}
		pair = await startPair(browser);
		const { a, b } = pair;
		const outside: string[] = [];
		let containedFileInfo = false;
		for (const page of [a, b]) page.on('request', (request) => {
			const url = new URL(request.url());
			if (url.origin !== site && ['https:', 'http:'].includes(url.protocol)) outside.push(url.origin);
			const payload = request.postData() || '';
			if (payload.includes(project) || payload.includes('Private project fixture') ||
				Object.values(expected).some((s) => payload.includes(s))) containedFileInfo = true;
		});
		await compare(a, b);
		await a.locator('input[aria-label="Select folder"]').setInputFiles(join(temp, project));
		await expect(b.getByText(/Test project/)).toHaveCount(0);
		const started = Date.now();
		await button(a, 'Send files').click();
		await expect(b.getByText('Test project/Audio/Take 01.wav', { exact: true })).toBeVisible({ timeout: operationTime });
		const reviewed = Date.now();
		await button(b, 'Accept files').click();
		await expect(b.getByText('Transfer complete', { exact: true })).toBeVisible({ timeout: operationTime });
		await expect(a.getByText('Transfer complete', { exact: true })).toBeVisible();
		const completed = Date.now();
		const download = b.waitForEvent('download');
		await button(b, 'Download all as ZIP').click();
		const zip = await (await download).path();
		const actual = JSON.parse(execFileSync('python3', ['-c',
			'import sys,zipfile,hashlib,json; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist()}))',
			zip], { encoding: 'utf8' }));
		expect(Object.keys(actual)).toHaveLength(count);
		expect(Object.entries(expected).every(([name, hash]) => actual[name] === hash)).toBe(true);
		expect(outside).toEqual([]);
		expect(containedFileInfo).toBe(false);
		// Completion survives refresh as an attestation only. No files are fetched back.
		await a.reload();
		await a.getByText(/Completed from recent invitations/).click();
		const prefix = new URL(pair.invitation).hash.slice(1, 9);
		await expect(a.locator('details li').filter({ hasText: prefix })).toContainText('Completion confirmed');
		await expect(a.getByText(/Test project/)).toHaveCount(0);
		if (count > 6) console.log(JSON.stringify({ browser: browser.version(), count, preparationMs: reviewed - started,
			transferMs: completed - reviewed, zipVerified: true, observedFileInfoInHttp: containedFileInfo }));
	} finally {
		if (pair) await closePair(pair.a, pair.b);
		await rm(temp, { recursive: true, force: true });
	}
});
