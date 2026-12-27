# Offline identity plan checks

Run from the repository root with the already initialized provider cache:

```sh
export TF_DATA_DIR="$PWD/.artifacts/beta/terraform/data"
.artifacts/beta/terraform/terraform -chdir=deploy/identity-managed test
node --test deploy/identity-managed/test-actions.cjs
```

The Terraform tests use a mock Auth0 provider and synthetic variables. All runs use plan only. They check the web callback, code flow, signing algorithm, connections, verification template, action bindings and rejection of invalid inputs. The JavaScript tests exercise the action handlers with synthetic events.

These checks do not verify live Auth0 behavior, mail delivery, or Google and Apple credentials.
