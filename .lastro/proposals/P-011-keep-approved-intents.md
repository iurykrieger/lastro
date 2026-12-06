# Keep approvals across re-extraction, and show what changed since an approval

A re-extraction should send back to review only the intents whose meaning changed, and the reviewer should see what
changed. Today an intent whose text is identical loses its approval when it moves to a use case the same proposal adds,
because a new use case's id is reserved again on every extraction; and an intent that did change comes back with no
trace of the wording the reviewer approved, so it looks unchanged.

## Matching by use case slug

When a proposal is extracted again, an intent keeps its status, approvals and review note when its change, the slug
of the use case it touches and its description (ignoring case and whitespace) match a reviewed intent of the previous
extraction. The use case is compared by slug, not by id: a use case the proposal adds keeps its slug across
extractions even when its reserved id changes. Everything else about carrying the review stays as it is.

## Asking the AI to keep approved wording

The extraction request for a re-extraction includes every reviewed intent of the previous extraction with its status,
its use case slug, its description and its quote, and the extraction prompt tells the model to repeat an approved or
amended intent word for word, on the same use case slug, whenever the edited prose does not change what that intent
promises, and to change it only where the prose changed its meaning.

## Showing what changed since an approval

When an intent that was approved or amended comes back to review, the proposal keeps the wording the reviewer had
approved on the intent, as `previous` (its description, its use case slug and who had approved it), until the intent
is reviewed again. The Markdown review the plugin renders, `lastro status` and the review app show that wording next
to the new one, with the words added and removed marked, and say that the intent came back because its text changed.
An intent that comes back only because it moved to another use case says so instead.

## The three SDKs

Matching by slug, the re-extraction request, the prompt and `previous` are the same in the TypeScript, Go and .NET
SDKs, and the .NET and Go prompts are generated again from the TypeScript ones.
