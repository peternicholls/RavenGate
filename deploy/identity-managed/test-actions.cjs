const assert = require('node:assert/strict');
const test = require('node:test');

for (const [file, handler] of [
  ['./registration.js', 'onExecutePreUserRegistration'],
  ['./login.js', 'onExecutePostLogin'],
]) {
  test(file + ' permits only selected addresses for the beta client', async () => {
    const action = require(file)[handler];
    const base = {
      client: { client_id: 'beta-client' },
      secrets: { CLIENT_ID: 'beta-client', ALLOWED_EMAILS: '["tester@example.test"]' },
    };
    for (const [email, client, expected] of [
      ['Tester@example.test', 'beta-client', false],
      ['other@example.test', 'beta-client', true],
      ['', 'beta-client', true],
      ['other@example.test', 'another-client', false],
    ]) {
      let denied = false;
      await action(
        { ...base, client: { client_id: client }, user: { email } },
        { access: { deny: () => { denied = true; } } },
      );
      assert.equal(denied, expected);
    }
  });
}
