exports.onExecutePreUserRegistration = async (event, api) => {
  if (event.client.client_id !== event.secrets.CLIENT_ID) return;
  const allowed = JSON.parse(event.secrets.ALLOWED_EMAILS);
  const email = String(event.user.email || '').trim().toLowerCase();
  if (!allowed.includes(email)) {
    api.access.deny('This beta is available to selected testers.');
  }
};
