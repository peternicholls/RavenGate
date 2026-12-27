import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import LandingPage from '../src/routes/+page.svelte';
import TechnologyPage from '../src/routes/technical/+page.svelte';
import HelpPage from '../src/routes/help/+page.svelte';
import PrivacyPage from '../src/routes/privacy/+page.svelte';
import LoginPage from '../src/routes/login/+page.svelte';
import NetworkPage from '../src/routes/test-network/+page.svelte';
import SupportPage from '../src/routes/support/+page.svelte';

describe('public beta pages', () => {
  it('introduces direct transfer and links to the workspace and network test', () => {
    const { body } = render(LandingPage);
    expect(body).toContain('Send files');
    expect(body).toContain('direct.');
    expect(body).toContain('Just your browser.');
    expect(body).toContain('Both people need a beta invitation');
    expect(body).toContain('You can approve one verified recipient per link.');
    expect(body).toContain('Tailscale may use a relay to carry encrypted traffic.');
    expect(body).toContain('Private. Secure.');
    expect(body).toContain('No cloud.');
    expect(body).toContain('Can I take back a file I’ve sent?');
    expect(body).toContain('keep both tabs open until the transfer finishes');
    expect(body).toContain('peer-to-peer transfer');
    expect(body).toContain('third-party file server');
    expect(body).not.toContain('between browsers');
    expect(body).toContain('href="/join"');
    expect(body).toContain('href="/app"');
    expect(body).toContain('href="/test-network"');
    expect(body).toContain('An encrypted file goes straight from your laptop');
  });

  it('explains approval, independent comparison and Tailnet limitations', () => {
    const { body } = render(HelpPage);
    for (const action of ['Copy invitation', 'Check invitation', 'Request access', 'Approve', 'Codes differ', 'Accept to folder', 'Accept files', 'Retry confirmation']) expect(body).toContain(action);
    expect(body).toContain('RavenGate never sends this email');
    expect(body).toContain('DERP');
    expect(body).toContain('Restart or resume');
    expect(body).toContain('Create and save test file');
    expect(body).toContain('10 minutes without a check-in');
    expect(body).toContain('waiting for approval, use the original link');
    for (const item of ['ZIP files', 'disc images', 'Video rushes', 'Project folders', 'audio']) expect(body).toContain(item);
    expect(render(TechnologyPage).body).toContain('Check a transfer yourself');
  });

  it('explains the retention profile and separation of file contents', () => {
    const { body } = render(PrivacyPage);
    expect(body).toContain('7 days');
    expect(body).toContain('10 minutes');
    expect(body).toContain('do not receive or store file contents');
  });

  it('renders account, diagnostics and support entry points without browser APIs', () => {
    expect(render(LoginPage).body).toContain('Checking available sign-in methods');
    expect(render(NetworkPage).body).toContain('Run network test');
    expect(render(SupportPage).body).toContain('Download support report');
  });
});
