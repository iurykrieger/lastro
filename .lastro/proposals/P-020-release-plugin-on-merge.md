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
