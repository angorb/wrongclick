# Security

## Reporting a problem

Please don't open a public issue. Use **Report a vulnerability** on the **Security** tab of this repository on GitHub. Only the maintainers can see it.

Tell us the version, the browser, and the steps or a page that shows the problem.

## Supported versions

Only the latest release gets security fixes.

## What counts

- A password, hidden or file field, or anything inside `data-wrongclick-private`, ends up in a report.
- A typed value ends up in a report although `capture.formValues` doesn't allow it.
- A page or frame that isn't in `allowedOrigins` can open the menu, change a report or read anything from it.
- The endpoint, headers or context reach a frame.
- Text from the page or a frame runs as code.

These are not problems in Wrongclick itself: reports that a logged-in user forges, and a server that shows reports without escaping them. See [Your server](README.md#your-server).
