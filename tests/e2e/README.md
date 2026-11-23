# End-to-end tests (Playwright)

Not set up yet. Playwright is installed at the start of the UI phase, before any UI work, and is a mandatory quality gate from then on.

Planned scope (Chromium first, to save disk space):

- Real-browser screenshot capture for visual review
- Mobile and desktop viewports; responsive layout checks
- Touch and drag interactions
- Navigation and gameplay interaction tests
- Browser console errors and asset-loading checks
- Visual regression after redesigns

UI work is not complete because it compiles or passes unit tests. Claude reviews the visual output independently.
