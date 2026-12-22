# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-11-30

### Added

- First version of the Vercel / Netlify integration, created from the Gladys JavaScript template.
- Vercel and Netlify accounts: one device per project or site, with the status of its latest deployment and its build duration, refreshed at a configurable interval.
- "Test the connection" button in the configuration.
- Scene triggers "Deployment status changed" and "Platform unreachable".
- Scene actions "Refresh the deployments", "Get the deployment status" and "Start a deployment".
- "Deployments" dashboard widget.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version, 0.16.1.
- Manifest texts in English, French, German and Spanish; cloud transport only.

### Removed

- The template's demo devices, the Open-Meteo example and their manifest entries.

[Unreleased]: https://github.com/prohand/gladys-vercel-netlify/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-vercel-netlify/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-vercel-netlify/releases/tag/v1.1.0
