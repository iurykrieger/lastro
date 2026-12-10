# Receipt: P-020 Release the plugin on every merge to main

Status: **applied** · submitted by Iury · baseline `sha256:bb0aef4a3cdc2431c21e74ccd29165b7f5be62533eb64e7840ae932c16ca623a` · approval `sha256:58885dbce61a52dc444044e16ae1ce84f454ff033fcd432719b6da34655cdb53`

Each merge into main publishes a new plugin version: the bump comes from the merged pull request's release labels, every manifest gets the new version, and the commit is tagged and released on GitHub with notes.

## Use cases

### ➕ UC-100 Release the plugin on every merge to main (add)

- After: Every push to main (a merged pull request) publishes a new version of the Lastro plugin with no manual bump. The bump comes from the labels of the merged pull request: release:major, release:minor or release:patch, the largest winning when there are several; release:skip publishes nothing; no release label, or a push to main that came from no pull request, is a patch. The new version is the plugin's current version with that part increased (major resets minor and patch, minor resets patch). It is written to the Claude Code plugin manifest, the Codex plugin manifest, the plugin's package and the Lastro board mod's manifest, and committed to main by the release automation with a message naming the version; that commit starts no other release. The commit is tagged v<version> and a GitHub release of that name is created from the tag, its notes listing the merged pull request with its title, link and author, followed by the notes GitHub generates since the previous tag. If the tag already exists, nothing is published and the run fails.
- **P-020.I-01** `approved` The bump is the largest of release:major, release:minor and release:patch on the merged pull request; release:skip publishes nothing; no release label, or a push from no pull request, is a patch.
- **P-020.I-02** `approved` The new version is the current one with the chosen part increased; a major bump resets minor and patch to zero, a minor bump resets patch to zero.
- **P-020.I-03** `approved` The new version is written to the Claude Code plugin, the Codex plugin, the plugin's package and the Lastro board mod, and committed to main with a message naming the version; that commit does not start another release.
- **P-020.I-04** `approved` The version commit is tagged v<version> and a GitHub release of that name is created, its notes listing the merged pull request (title, link, author) followed by GitHub's generated notes since the previous tag.
- **P-020.I-05** `approved` When the tag for the new version already exists, nothing is published and the run fails.
- Gains: P-020.PF-01, P-020.PF-02, P-020.PF-03, P-020.PF-04, P-020.PF-05, P-020.PF-06, P-020.PF-07, P-020.PF-08, P-020.PF-09, P-020.PF-10, P-020.PF-11, P-020.PF-12, P-020.PF-13, P-020.PF-14

## Proofs

- **P-020.PF-01** ✅ proved — A merged pull request with release:skip publishes nothing, whatever other labels it has. (P-020.I-01, release_bump/release_bump)

  ```
  proof P-020.PF-01 on release_bump
  when
    -- "on the merged pull request"
    input.fromPr
    -- "release:skip publishes nothing"
    and input.skip
  ensures
    -- "publishes nothing"
    output.bump = "none"
  ```

- **P-020.PF-02** ✅ proved — Without release:skip, a release:major label makes a major bump, whatever other labels it has. (P-020.I-01, release_bump/release_bump)

  ```
  proof P-020.PF-02 on release_bump
  when
    -- "on the merged pull request"
    input.fromPr
    -- "release:skip publishes nothing"
    and not input.skip
    -- "release:major"
    and input.major
  ensures
    -- "The bump is the largest"
    output.bump = "major"
  ```

- **P-020.PF-03** ✅ proved — Without release:skip or release:major, release:minor makes a minor bump. (P-020.I-01, release_bump/release_bump)

  ```
  proof P-020.PF-03 on release_bump
  when
    -- "on the merged pull request"
    input.fromPr
    -- "release:skip publishes nothing"
    and not input.skip
    -- "The bump is the largest of release:major, release:minor and release:patch"
    and not input.major
    -- "release:minor"
    and input.minor
  ensures
    -- "The bump is the largest"
    output.bump = "minor"
  ```

- **P-020.PF-04** ✅ proved — A merged pull request with neither skip, major nor minor (release:patch or no release label) is a patch. (P-020.I-01, release_bump/release_bump)

  ```
  proof P-020.PF-04 on release_bump
  when
    -- "on the merged pull request"
    input.fromPr
    -- "release:skip publishes nothing"
    and not input.skip
    -- "The bump is the largest of release:major, release:minor and release:patch"
    and not input.major
    -- "The bump is the largest of release:major, release:minor and release:patch"
    and not input.minor
  ensures
    -- "no release label, or a push from no pull request, is a patch"
    output.bump = "patch"
  ```

- **P-020.PF-05** ✅ proved — A push to main that came from no pull request is a patch, whatever the labels. (P-020.I-01, release_bump/release_bump)

  ```
  proof P-020.PF-05 on release_bump
  when
    -- "a push from no pull request"
    not input.fromPr
  ensures
    -- "is a patch"
    output.bump = "patch"
  ```

- **P-020.PF-06** ✅ proved — A major bump increases major and resets minor and patch to zero. (P-020.I-02, release_version/release_version)

  ```
  proof P-020.PF-06 on release_version
  when
    -- "a major bump"
    input.bump = "major"
  ensures
    -- "the chosen part increased"
    output.major = input.major + 1
    -- "a major bump resets minor and patch to zero"
    and output.minor = 0
    -- "a major bump resets minor and patch to zero"
    and output.patch = 0
  ```

- **P-020.PF-07** ✅ proved — A minor bump keeps major, increases minor and resets patch to zero. (P-020.I-02, release_version/release_version)

  ```
  proof P-020.PF-07 on release_version
  when
    -- "a minor bump"
    input.bump = "minor"
  ensures
    -- "The new version is the current one"
    output.major = input.major
    -- "the chosen part increased"
    and output.minor = input.minor + 1
    -- "a minor bump resets patch to zero"
    and output.patch = 0
  ```

- **P-020.PF-08** ✅ proved — A patch bump keeps major and minor and increases patch. (P-020.I-02, release_version/release_version)

  ```
  proof P-020.PF-08 on release_version
  when
    -- "the chosen part"
    input.bump = "patch"
  ensures
    -- "The new version is the current one"
    output.major = input.major
    -- "The new version is the current one"
    and output.minor = input.minor
    -- "the chosen part increased"
    and output.patch = input.patch + 1
  ```

- **P-020.PF-09** ✅ proved — Whatever the bump and the tags, the four manifests carry one version after the release script runs. (P-020.I-03, release_run/release_run)

  ```
  proof P-020.PF-09 on release_run
  ensures
    -- "the Claude Code plugin, the Codex plugin, the plugin's package and the Lastro board mod"
    output.sameVersion
  ```

- **P-020.PF-10** 🟡 evidenced — A minor release with a free tag writes the new version to all four manifests. (P-020.I-03, release_run/release_run)

  ```
  proof P-020.PF-10 on release_run
  -- "The new version is written to the Claude Code plugin, the Codex plugin, the plugin's package and the Lastro board mod"
  given
    input.bump = "minor"
    input.tagExists = false
  expect
    output.written = 4 and output.sameVersion and not output.failed
  ```

- **P-020.PF-11** 🟡 evidenced — The workflow commits the manifests to main with a message naming the new version. (P-020.I-03, release_workflow/release_workflow)

  ```
  proof P-020.PF-11 on release_workflow
  -- "committed to main with a message naming the version"
  given
    input.step = "commit-names-version"
  expect
    output.present
  ```

- **P-020.PF-12** 🟡 evidenced — The workflow skips a push whose commit is the release commit. (P-020.I-03, release_workflow/release_workflow)

  ```
  proof P-020.PF-12 on release_workflow
  -- "that commit does not start another release"
  given
    input.step = "no-loop"
  expect
    output.present
  ```

- **P-020.PF-13** ✅ proved — When the new version's tag already exists, the release script fails and no manifest changes. (P-020.I-05, release_run/release_run)

  ```
  proof P-020.PF-13 on release_run
  when
    -- "When the tag for the new version already exists"
    input.tagExists
    -- "the new version"
    and input.bump != "none"
  ensures
    -- "the run fails"
    output.failed
    -- "nothing is published"
    and output.unchanged
  ```

- **P-020.PF-14** 🟡 evidenced — The workflow takes the version from the release script, so its failure ends the run before the commit, tag and release. (P-020.I-05, release_workflow/release_workflow)

  ```
  proof P-020.PF-14 on release_workflow
  -- "nothing is published and the run fails"
  given
    input.step = "fails-before-publishing"
  expect
    output.present
  ```


## Regression

202 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

2 intent(s) proved formally, 2 evidenced, 1 beyond proof.

- P-020.I-03 evidenced: P-020.PF-10: a scenario: empirical evidence; P-020.PF-11: a scenario: empirical evidence; P-020.PF-12: a scenario: empirical evidence
- P-020.I-05 evidenced: P-020.PF-14: a scenario: empirical evidence
- P-020.I-04 beyond proof: external-code

## Feature map

No other feature depends on the ones this proposal changes.

- UC-100 Release the plugin on every merge to main: command `.github/workflows/release.yml`

## Snapshots

- after examples `docs/P-020/UC-100/I-01/after/examples-release_bump.json` sha256:381d07e945f4c072ae2c6cb14835b82122e4e8ba8db303c75b1ba66e4c204147
- after examples `docs/P-020/UC-100/I-01/after/examples-release_run.json` sha256:7f12a2f00b8eddcd0c11deb305668ca2f95fee31737e99cec631f519d6b0b81b
- after examples `docs/P-020/UC-100/I-01/after/examples-release_version.json` sha256:0d709808f6569e1d0b6a5697c75489d3529d8687274d2f7fd7e38046638acfd7
- after examples `docs/P-020/UC-100/I-01/after/examples-release_workflow.json` sha256:a28eeb81e61d0273ad6871c92d208d1f782179d4b961bf16a3455ea4d2f0b494
- after contract `docs/P-020/UC-100/I-01/after/model-release_bump.json` sha256:a7289baabd8b8b0e92ca3e1ae32b6fc8a8310a55690331c112425c185c7a40be
- after contract `docs/P-020/UC-100/I-01/after/model-release_run.json` sha256:10f76785f909be37790c571cfe9ff737a87305583add0787613d1fdd6b7f7e50
- after contract `docs/P-020/UC-100/I-01/after/model-release_version.json` sha256:07eb5f623d453a6f563f13a38ba54ac686600c4f617cd0d0bb258b4a5c6b1464
- after contract `docs/P-020/UC-100/I-01/after/model-release_workflow.json` sha256:f4a6be4141cbac6b315d184a68a376f327ccd72301527343e249172384ec6209
- after examples `docs/P-020/UC-100/I-02/after/examples-release_bump.json` sha256:381d07e945f4c072ae2c6cb14835b82122e4e8ba8db303c75b1ba66e4c204147
- after examples `docs/P-020/UC-100/I-02/after/examples-release_run.json` sha256:7f12a2f00b8eddcd0c11deb305668ca2f95fee31737e99cec631f519d6b0b81b
- after examples `docs/P-020/UC-100/I-02/after/examples-release_version.json` sha256:0d709808f6569e1d0b6a5697c75489d3529d8687274d2f7fd7e38046638acfd7
- after examples `docs/P-020/UC-100/I-02/after/examples-release_workflow.json` sha256:a28eeb81e61d0273ad6871c92d208d1f782179d4b961bf16a3455ea4d2f0b494
- after contract `docs/P-020/UC-100/I-02/after/model-release_bump.json` sha256:a7289baabd8b8b0e92ca3e1ae32b6fc8a8310a55690331c112425c185c7a40be
- after contract `docs/P-020/UC-100/I-02/after/model-release_run.json` sha256:10f76785f909be37790c571cfe9ff737a87305583add0787613d1fdd6b7f7e50
- after contract `docs/P-020/UC-100/I-02/after/model-release_version.json` sha256:07eb5f623d453a6f563f13a38ba54ac686600c4f617cd0d0bb258b4a5c6b1464
- after contract `docs/P-020/UC-100/I-02/after/model-release_workflow.json` sha256:f4a6be4141cbac6b315d184a68a376f327ccd72301527343e249172384ec6209
- after examples `docs/P-020/UC-100/I-03/after/examples-release_bump.json` sha256:381d07e945f4c072ae2c6cb14835b82122e4e8ba8db303c75b1ba66e4c204147
- after examples `docs/P-020/UC-100/I-03/after/examples-release_run.json` sha256:7f12a2f00b8eddcd0c11deb305668ca2f95fee31737e99cec631f519d6b0b81b
- after examples `docs/P-020/UC-100/I-03/after/examples-release_version.json` sha256:0d709808f6569e1d0b6a5697c75489d3529d8687274d2f7fd7e38046638acfd7
- after examples `docs/P-020/UC-100/I-03/after/examples-release_workflow.json` sha256:a28eeb81e61d0273ad6871c92d208d1f782179d4b961bf16a3455ea4d2f0b494
- after contract `docs/P-020/UC-100/I-03/after/model-release_bump.json` sha256:a7289baabd8b8b0e92ca3e1ae32b6fc8a8310a55690331c112425c185c7a40be
- after contract `docs/P-020/UC-100/I-03/after/model-release_run.json` sha256:10f76785f909be37790c571cfe9ff737a87305583add0787613d1fdd6b7f7e50
- after contract `docs/P-020/UC-100/I-03/after/model-release_version.json` sha256:07eb5f623d453a6f563f13a38ba54ac686600c4f617cd0d0bb258b4a5c6b1464
- after contract `docs/P-020/UC-100/I-03/after/model-release_workflow.json` sha256:f4a6be4141cbac6b315d184a68a376f327ccd72301527343e249172384ec6209
- after examples `docs/P-020/UC-100/I-04/after/examples-release_bump.json` sha256:381d07e945f4c072ae2c6cb14835b82122e4e8ba8db303c75b1ba66e4c204147
- after examples `docs/P-020/UC-100/I-04/after/examples-release_run.json` sha256:7f12a2f00b8eddcd0c11deb305668ca2f95fee31737e99cec631f519d6b0b81b
- after examples `docs/P-020/UC-100/I-04/after/examples-release_version.json` sha256:0d709808f6569e1d0b6a5697c75489d3529d8687274d2f7fd7e38046638acfd7
- after examples `docs/P-020/UC-100/I-04/after/examples-release_workflow.json` sha256:a28eeb81e61d0273ad6871c92d208d1f782179d4b961bf16a3455ea4d2f0b494
- after contract `docs/P-020/UC-100/I-04/after/model-release_bump.json` sha256:a7289baabd8b8b0e92ca3e1ae32b6fc8a8310a55690331c112425c185c7a40be
- after contract `docs/P-020/UC-100/I-04/after/model-release_run.json` sha256:10f76785f909be37790c571cfe9ff737a87305583add0787613d1fdd6b7f7e50
- after contract `docs/P-020/UC-100/I-04/after/model-release_version.json` sha256:07eb5f623d453a6f563f13a38ba54ac686600c4f617cd0d0bb258b4a5c6b1464
- after contract `docs/P-020/UC-100/I-04/after/model-release_workflow.json` sha256:f4a6be4141cbac6b315d184a68a376f327ccd72301527343e249172384ec6209
- after examples `docs/P-020/UC-100/I-05/after/examples-release_bump.json` sha256:381d07e945f4c072ae2c6cb14835b82122e4e8ba8db303c75b1ba66e4c204147
- after examples `docs/P-020/UC-100/I-05/after/examples-release_run.json` sha256:7f12a2f00b8eddcd0c11deb305668ca2f95fee31737e99cec631f519d6b0b81b
- after examples `docs/P-020/UC-100/I-05/after/examples-release_version.json` sha256:0d709808f6569e1d0b6a5697c75489d3529d8687274d2f7fd7e38046638acfd7
- after examples `docs/P-020/UC-100/I-05/after/examples-release_workflow.json` sha256:a28eeb81e61d0273ad6871c92d208d1f782179d4b961bf16a3455ea4d2f0b494
- after contract `docs/P-020/UC-100/I-05/after/model-release_bump.json` sha256:a7289baabd8b8b0e92ca3e1ae32b6fc8a8310a55690331c112425c185c7a40be
- after contract `docs/P-020/UC-100/I-05/after/model-release_run.json` sha256:10f76785f909be37790c571cfe9ff737a87305583add0787613d1fdd6b7f7e50
- after contract `docs/P-020/UC-100/I-05/after/model-release_version.json` sha256:07eb5f623d453a6f563f13a38ba54ac686600c4f617cd0d0bb258b4a5c6b1464
- after contract `docs/P-020/UC-100/I-05/after/model-release_workflow.json` sha256:f4a6be4141cbac6b315d184a68a376f327ccd72301527343e249172384ec6209

## Decisions

- **D1** A merged pull request with no release label: what does it publish? → A patch release (Iury)

## Not promised

- Commit messages are not read to choose the bump (no Conventional Commits).
- The SDK packages (npm, NuGet, Go) are not versioned or published by this release.
- Nothing is published to any package registry; the marketplace reads the plugin from the repository.
- Release labels are not created automatically; they must exist in the repository.

