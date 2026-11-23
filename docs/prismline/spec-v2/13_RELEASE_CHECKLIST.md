# 13 — RELEASE, SECURITY, PERFORMANCE, LICENSING & RISK DECISIONS
**Production release is Gate 7 only.** A playable local build, demo link, or green core suite is not automatically a commercial-ready game.

## Initial web scope
- Static HTTPS hosting. No account, server leaderboard, payment, third-party advertising, or required backend in v1.
- State stored locally: settings, best score, and last settled turn snapshot. Notify user browser/site-data clearing may erase it; confirm manual reset.
- Optional PWA/offline install can be enabled **only** after testing service-worker update/rollback, offline cold/warm starts, cache busting, and stale code+asset compatibility.
- Never use browser client data as secure proof for later competitive/prize leaderboards; future competitive system needs a separate trust design.

## Browser and device sign-off
- P0: real Android Chrome 320×568 and ~360×800, real iPhone Safari, desktop Chrome/Edge; pointer/keyboard/menu and asset loading.
- P1: Firefox/Safari desktop, high-DPI 412×915, low-end Android, throttled 4G/offline where supported.
- Test landscape behavior gracefully even if portrait is preferred; no silent clipping.
- Verify WebGL unavailable/context-loss handling, sound user-gesture unlock, `visibilitychange`, page reload, interrupted animation, local save migration, tap gestures and touch scrolling.

## Performance targets (unverified until measured)
- Aim for smooth 60 FPS on representative midrange Android; stable 30 FPS fallback on supported low-end devices.
- Target ≤3 MB compressed initial essential transfer and ≤4 s cold first-playable on a **documented** representative throttled 4G test. These are acceptance targets, not historical measurements.
- Minimum 30-minute repeat-run stress with stable memory behavior, no accumulating listeners/sprites/particles or inconsistent frame pacing.
- Record test profile, cold/warm cache, device model, browser version, transfer bytes, first interactive time, frame-time percentiles, garbage collection stalls where observable.

## Accessibility and user trust
- Non-drag touch alternative plus keyboard route, DOM-visible focus and readable selected-bar descriptions; validate with screen readers rather than relying solely on Phaser canvas.
- Reduced-motion mode, independent music/SFX, high-contrast variant, noncolor semantics, readable labels and no dangerous flashing.
- Explain why a run ended and why an Advance Row action is available.
- Fairness report: 10k reproducible seeds, distinct player policies, outlier examples, at least ten observed human sessions; report, then approve numeric balance change if needed.

## Legal / assets / public name
- Public name, domain and trademark clearance pending. **Project Prismline is only a working codename.**
- Original sprites, jewel art, copy, mascot (if ever), sounds, fonts and UI. Do not use store screenshots or original Jewel Sliding assets as ship content.
- For every third-party item capture name, license, source URL, author, modifications, attribution obligations and delivery folder; check distribution compatibility.
- Check standard Phaser MIT license and avoid accidental Phaser AE license substitution; include required notices.
- Manrope usage requires acquiring correctly licensed files and including applicable SIL OFL notice; do not redistribute font files via chat.
- Privacy/security review adapted to actual hosting location and audience; if analytics/cookies/ads added later, revisit consent/legal obligations.

## Gate 7 SHIP/NO-SHIP table
- [ ] Owner approves final public brand and legal/asset review.
- [ ] Phase 0–6 gate reports all marked APPROVED (and regression gates reopened/closed).
- [ ] No P0 defects or mandatory test BLOCKED/NOT RUN.
- [ ] Final production build hash, deploy URL and smoke-test evidence recorded.
- [ ] Rollback to previous build demonstrated.
- [ ] HTTPS, cache-control, error recovery and storage migration documented.
- [ ] Performance/fairness/accessibility acceptance recorded with evidence.
- [ ] Release notes, support channel/process and critical-bug patch workflow set.

If any checkbox mandatory for the agreed scope is unmet: **NO SHIP** and return to the responsible phase.
