import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import { fileURLToPath } from 'node:url';

const shared = fileURLToPath(new URL('../shared', import.meta.url));
const root = fileURLToPath(new URL('.', import.meta.url));

// Set only by scripts/acceptance-local.sh. Without it, SvelteKit does not recognise
// `+page.testpage` files, so the signaling test page is not part of the build.
const testPage = process.env.SIGNALING_TEST_PAGE === '1';

export default defineConfig({
	server: {
		fs: { allow: [root, shared] },
		// An automatic reload would look like a lost page and restart connection setup.
		hmr: testPage ? false : undefined
	},
	plugins: [
		sveltekit({
			version: {
				// Stable local build identity keeps generated artifacts reproducible.
				name: 'local-foundation'
			},
			// Unit tests and builds rewrite this folder without the test page, so the acceptance
			// site keeps its own and can stay open while they run.
			outDir: testPage ? '.svelte-kit-acceptance' : '.svelte-kit',
			extensions: testPage ? ['.svelte', '.testpage'] : ['.svelte'],
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
			// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
			// See https://svelte.dev/docs/kit/adapters for more information about adapters.
			adapter: adapter()
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', 'tests/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
