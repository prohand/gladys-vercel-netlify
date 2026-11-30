# Vercel / Netlify

Follow the deployments of your Vercel projects and Netlify sites in Gladys: one device per project with the status of its latest deployment, scene triggers when a deployment fails or goes live, scene actions to refresh or start a deployment, and a dashboard widget.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-vercel-netlify/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Vercel / Netlify** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-vercel-netlify · Open in a codespace: https://codespaces.new/prohand/gladys-vercel-netlify

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-vercel-netlify:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
