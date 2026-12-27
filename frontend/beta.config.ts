import { defineConfig, devices } from '@playwright/test';
import { hostedRehearsal, site } from './beta/origin';

// These tests use only isolated synthetic accounts from the local beta runtime.
// Never target an external hostname or persist browser traces containing invitations.
export default defineConfig({
	testDir: './beta',
	...(hostedRehearsal ? { testMatch: /\/(identity|sample|site|verify|tailnet)\.spec\.ts$/ } : {}),
	outputDir: '../.artifacts/beta/playwright',
	workers: 1,
	fullyParallel: false,
	retries: 0,
	timeout: 100_000,
	expect: { timeout: 12_000 },
	reporter: [['list']],
	use: {
		baseURL: site,
		ignoreHTTPSErrors: true,
		trace: 'off',
		screenshot: 'off',
		video: 'off'
	},
	projects: [
		{ name: 'chrome', use: { ...devices['Desktop Chrome'], ...(process.env.BETA_CHROME_EXECUTABLE ? { launchOptions: { executablePath: process.env.BETA_CHROME_EXECUTABLE } } : { channel: 'chrome' }) } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'edge', use: { ...devices['Desktop Edge'], ...(process.env.BETA_EDGE_EXECUTABLE ? { launchOptions: { executablePath: process.env.BETA_EDGE_EXECUTABLE } } : { channel: 'msedge' }) } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } }
	]
});
