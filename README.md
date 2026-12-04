# Imaging Validation Lab

An independent QA portfolio project for a simulated clinical imaging workflow. A synthetic capture moves from receipt to review and approval, with an audit record attached to each transition.

| Evidence | What it shows |
|---|---|
| [Validation packet](validation/protocol.md) | Intended use, risk assessment, linked test IDs, UAT, defect triage and release decision |
| [API and SQL tests](tests/api.test.mjs) | Duplicate capture handling, role checks, approval controls, audit integrity and transaction rollback |
| [Playwright workflow](tests/worklist.spec.ts) | Browser review from receipt to visible audit history |
| [Postman collection](tools/imaging.postman_collection.json) | Repeatable API workflow with response assertions |
| [GitHub Actions](.github/workflows/quality.yml) | CI configuration and browser evidence retention |
| [Local execution record](validation/execution.md) | Executed test results and remaining coverage |

## Run it

Use Node.js 24 and npm.

```sh
npm ci
npm test
npx playwright install chromium
npm run test:ui
npm start
```

Open http://127.0.0.1:3100. Start the browser suite with port 3100 free. To use Postman, start the app, import the collection and run it in order against a fresh server.

## Scope

The lab uses a plain browser UI, Node.js and in-memory SQLite. The capture device is represented by an ID and a deterministic digest fixture. The demo checks digest format and consistent replay. It uses no images or clinical data and makes no clinical decision. Static test roles, an in-memory audit store and a confirmation checkbox demonstrate workflow mechanics. This is a portfolio exercise. Production qualification, real electronic signatures, and formal validation approval are outside its scope.
