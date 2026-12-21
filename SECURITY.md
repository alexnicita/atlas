# Reporting a security or privacy issue

Please report problems in the latest release privately through **Security → Report a vulnerability** on the [repository](https://github.com/alexnicita/linkedin-atlas/security). If that option is unavailable, open a public issue asking for a private reporting channel. Leave out the details until a private channel is available.

Include your browser version, the release or commit you tested, expected behavior and steps to reproduce with invented data. Never attach a LinkedIn export, a real profile, message contents, screenshots of a personal network or credentials.

## Scope

Reports about unintended network requests, persistent storage, unsafe handling of untrusted archives, rendering of imported values or CSV export behavior are especially helpful.

For sensitive imports, use a trusted local build in a browser without untrusted extensions. The production app analyzes files in memory. A file you choose to save or a link you open leaves that boundary. The development server is for development with synthetic examples.
