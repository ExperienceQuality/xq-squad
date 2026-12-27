<!-- Use this template for version-bump / release PRs (#29). -->

## Release

- **Version:** vX.Y.Z
- **Semver class:** patch | minor | major
- **Why this class:** (map to CONTRIBUTING consumer-impact rules)
- **Do not repeat 1.0.4:** required-behavior changes are not a patch.

## Files in this PR (required together)

- [ ] `distribution/.squad/squad.json` — `version` + `release_tag` bumped together
- [ ] `CHANGELOG.md` — this version’s section; **breaking / required-behavior** called out if any
- [ ] `README.md` — install/upgrade examples and version references match `release_tag`
- [ ] (Major) `docs/v4.0.0-rollout.md` or successor rollout doc updated when consumer phased order changes

## Consumer impact

- Upgrade impact: none | optional opt-in | required behavior | migration needed
- Migration notes (or “none”):

## Checks

- [ ] CI green (`validate-and-test`)
- [ ] `bash scripts/package-release.sh --version vX.Y.Z` dry run succeeds

## References

- Playbook: `docs/release-process.md`
- Rollout: `docs/v4.0.0-rollout.md`
- Issue: ExperienceQuality/xq-squad#29