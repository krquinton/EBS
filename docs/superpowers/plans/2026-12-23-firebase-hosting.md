# Firebase Hosting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Serve the `ebs/` folder from https://ebsuzara.web.app, published by hand.
**Architecture:** One `hosting` block in `firebase.json`; no app code changes.
**Tech Stack:** Firebase CLI 15.
**Spec:** docs/superpowers/specs/2026-12-23-firebase-hosting-design.md

## Global Constraints
- Always deploy with `--only hosting`; never publish without the owner's OK.
- `firestore.rules` and hidden files are not served.

## Review Focus
- An old cached script with a new page: every file is sent with `Cache-Control: no-cache` (checked on live in Task 2).
- Unsent entries on the old link: sync each device before it moves (Task 3).

### Task 1: Settings, on localhost
- [x] Add `hosting` and the emulator port 5005 to `firebase.json`.
- [x] Start `ebs-hosting` from `.claude/launch.json`. Every file in `ebs/` matches byte for byte. The emulator (CLI 15.37.0) ignores `ignore` and does not send the header, so check those two in Task 2.
- [x] The deploy file list has 40 files, without `firestore.rules`; the deploy config has `no-cache` for `**`.
- [x] `/`, `/m/` and `/hours/` show the sign-in screen with no console errors.
- [ ] Commit.

### Task 2: Publish (needs the owner's OK)
- [x] Check that `HEAD:ebs` equals the `gh-pages` tree and that `ebs/` has no uncommitted changes.
- [x] `firebase deploy --only hosting --project ebsuzara`
- [x] On https://ebsuzara.web.app: every file matches and has `Cache-Control: no-cache`, and `/firestore.rules` gives 404.
- [ ] The owner signs in and installs both phone apps in real Edge or Chrome.

### Task 3: Move the devices
- [ ] Publish every update to both links for one week.
- [ ] Per device: sync on the old link, open the new one, sign in, install, delete the old app.
- [ ] Ask for a separate OK before closing the old link.
