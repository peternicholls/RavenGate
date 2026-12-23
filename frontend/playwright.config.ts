import { defineConfig, devices } from '@playwright/test';

// Needs the environment started by `scripts/acceptance-local.sh up`.
export default defineConfig({
	testDir: './e2e',
	// The soak takes 15 minutes, so it runs only through `scripts/acceptance-local.sh soak`.
	testIgnore: process.env.SIGNALING_SOAK_MINUTES ? [] : ['**/soak.spec.ts'],
	outputDir: '../.artifacts/acceptance/playwright',
	// All tests share eight PHP workers, so they run one at a time.
	workers: 1,
	fullyParallel: false,
	retries: 0,
	timeout: 90_000,
	reporter: [['list']],
	use: {
		baseURL: 'https://localhost:8443',
		// The certificate is created for each environment and is not installed on this computer.
		ignoreHTTPSErrors: true
	},
	projects: [
		{ name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } }
	]
});
