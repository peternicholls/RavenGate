import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import LandingPage from '../src/routes/+page.svelte';

describe('foundation landing page', () => {
	it('renders the application shell heading and documentation link', () => {
		const { body } = render(LandingPage);
		expect(body).toContain('<h1>Welcome to SvelteKit</h1>');
		expect(body).toContain('href="https://svelte.dev/docs/kit"');
	});
});
