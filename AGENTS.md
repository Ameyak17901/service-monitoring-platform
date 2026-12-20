# Repository Guidelines

## Project Structure & Module Organization

This repository is currently empty: it has no committed source code, tests, or assets. As the project takes shape, keep application code in a clearly named source directory (such as `src/`), tests in `tests/` or alongside the modules they cover, and static assets in `assets/`. Update this guide when the actual layout is established.

## Build, Test, and Development Commands

No build system or development commands are configured yet. When adding one, document the canonical setup, run, and test commands here and in the project README. Prefer commands that work from the repository root and do not depend on machine-specific paths.

## Coding Style & Naming Conventions

No language-specific formatter or linter is configured. Follow the conventions of the language and framework selected for the project, use consistent indentation, and choose descriptive names. Add formatter and lint configuration with the first implementation so contributors can apply the same rules automatically.

## Testing Guidelines

There is no test framework or coverage requirement yet. Add tests with new behavior, use names that describe the behavior under test (for example, `test_<behavior>` or `<module>.test.<ext>` as appropriate to the chosen stack), and document how to run them. Keep tests deterministic and independent of local machine state.

## Commit & Pull Request Guidelines

No Git history is available to establish a commit convention. Use short, imperative commit subjects (for example, `Add input validation`) until a project-specific convention is adopted. Pull requests should summarize the change, explain how it was checked, link related issues when available, and include screenshots for user-visible changes.

## Security & Configuration

Do not commit credentials, tokens, or machine-specific configuration. Provide safe example configuration (such as `.env.example`) when the application needs environment variables, and document required values without including secrets.
