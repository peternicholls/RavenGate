import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { fileURLToPath } from 'node:url';

const shared = fileURLToPath(new URL('../shared', import.meta.url));
const root = fileURLToPath(new URL('.', import.meta.url));

// Set only by scripts/acceptance-local.sh. Without it, SvelteKit does not recognise
// `+page.testpage` files, so the signaling test page is not part of the build.
const testPage = process.env.SIGNALING_TEST_PAGE === '1';
const mount = process.env.VITE_RAVENGATE_BASE ?? '';
if (mount !== '' && mount !== '/ravengate') throw new Error('Unsupported website mount.');

export default defineConfig({
	define: { 'import.meta.env.VITE_RAVENGATE_BASE': JSON.stringify(mount) },
	// The extra Figtree symbols fit under Vite's default inlining threshold.
	// Keep every font on the same origin without allowing data: font sources.
	build: { assetsInlineLimit: 0 },
	server: {
		fs: { allow: [root, shared] },
		// An automatic reload would look like a lost page and restart connection setup.
		hmr: testPage ? false : undefined
	},
	plugins: [
		sveltekit({
			...(mount ? { paths: { base: mount, relative: false } } : {}),
			// SvelteKit hashes its inline bootstrap when it pre-renders the site.
			csp: testPage ? undefined : {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'worker-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['none'],
					'form-action': ['self']
				}
			},
			version: {
				// Stable local build identity keeps generated artifacts reproducible.
				name: process.env.RAVENGATE_BUILD_ID ?? 'local-beta'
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

			// Public pages are pre-rendered. Account and share state are loaded at runtime.
			adapter: adapter({ fallback: '200.html' })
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
