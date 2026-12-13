# Release the plugin on every merge to main

Every time a pull request is merged into main, the repository publishes a new version of the Lastro plugin on its own,
with no one bumping numbers by hand.

The size of the bump comes from the labels of the merged pull request: `release:major`, `release:minor` or
`release:patch`. When it has more than one, the largest wins. A pull request with `release:skip` publishes nothing.
A merge with no release label, or a push to main that came from no pull request, is a patch. Labels are used rather
than commit messages because merges into main are squashed with free-form titles, and a label can be fixed on the
pull request before merging without rewriting history.

The new version is the plugin's current version with that part increased (major resets minor and patch, minor resets
patch). It is written to every manifest that carries the plugin's version: the Claude Code plugin, the Codex plugin and
the plugin's package, and the Lastro board mod, so the marketplace always offers one version. The change is committed
to main by the release automation with a message that names the new version, and that commit does not start another
release.

The commit is tagged `v<version>`, and a GitHub release with the same name is created from the tag. Its notes list the
merged pull request with its title, link and author, followed by the notes GitHub generates since the previous tag.
If the tag already exists, nothing is published and the run fails, so a version is never released twice.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-release-plugin-on-merge` (approved): The bump is the largest of release:major, release:minor and release:patch on the merged pull request; release:skip publishes nothing; no release label, or a push from no pull request, is a patch.
- **I-02** add `F-release-plugin-on-merge` (approved): The new version is the current one with the chosen part increased; a major bump resets minor and patch to zero, a minor bump resets patch to zero.
- **I-03** add `F-release-plugin-on-merge` (approved): The new version is written to the Claude Code plugin, the Codex plugin, the plugin's package and the Lastro board mod, and committed to main with a message naming the version; that commit does not start another release.
- **I-04** add `F-release-plugin-on-merge` (approved): The version commit is tagged v<version> and a GitHub release of that name is created, its notes listing the merged pull request (title, link, author) followed by GitHub's generated notes since the previous tag.
- **I-05** add `F-release-plugin-on-merge` (approved): When the tag for the new version already exists, nothing is published and the run fails.

## Applied

- add `F-release-plugin-on-merge`

Proofs:

- `P-skip-publishes-nothing.F-release-plugin-on-merge`
- `P-major-wins.F-release-plugin-on-merge`
- `P-minor-over-patch.F-release-plugin-on-merge`
- `P-otherwise-patch.F-release-plugin-on-merge`
- `P-no-pull-request-is-patch.F-release-plugin-on-merge`
- `P-major-resets-minor-and-patch.F-release-plugin-on-merge`
- `P-minor-resets-patch.F-release-plugin-on-merge`
- `P-patch-increases-patch.F-release-plugin-on-merge`
- `P-manifests-never-disagree.F-release-plugin-on-merge`
- `P-every-manifest-written.F-release-plugin-on-merge`
- `P-commit-names-version.F-release-plugin-on-merge`
- `P-commit-starts-no-release.F-release-plugin-on-merge`
- `P-existing-tag-fails-unchanged.F-release-plugin-on-merge`
- `P-fails-before-publishing.F-release-plugin-on-merge`
