# Spark memory and multiple authoring chats — proposed scope

## Available chats

In Studio, open the conversation menu and choose **New chat**. This creates a private conversation on the current Spark. The name is optional. When Preview is expanded, its toolbar offers the same menu under **Chats**. Creating a chat opens its composer, and cancelling keeps Preview expanded. **Edit the draft** starts an independent PI session against the same files, datasets and current draft. **Discuss this Spark** answers questions and accepts context pasted into that conversation. Use the conversation selector to reopen previous chats. Existing messages remain under **Original chat**.

Use **Move current chat to trash** in the conversation menu to move the selected chat to **Chat trash** after confirmation. The original chat is permanent. Chat trash is private to each user and Spark, with separate lists for Studio and published discussions. Restore reopens the conversation. **Delete permanently** asks for confirmation and removes that conversation’s history, private calculation replies and run records. Spark files, saved analyses and draft revisions remain available. A running chat must finish or be stopped before deletion.


Discuss has no editing tools. It can retrieve bounded evidence from configured sources under the caller’s permissions and read up to 100 complete rows and 24 KiB from each of three relevant saved datasets. Each dataset reports its total and included row counts. Studio discussions can use a bounded source excerpt when the caller has source access. Conversation context is private. Uploads, editing the data model and saving shared context are separate authoring operations.

For rankings, comparisons and trends over saved datasets, PI can generate a private Python calculation. The isolated analysis worker reads complete authorized inputs, up to 10,000 rows or 8 MiB combined. Arithmetic requests require an executed Python calculation, including follow-ups. Direct answers can explain or compare already reported values. Replies distinguish direct answers from Python runs. Dataset badges open the existing dataset reviewer for draft editors with source access. Other readers use the read-only database inspector, scoped to their draft or published release. Connected record badges open the same inspector with the authorized evidence from that reply. A Python answer includes an **Inspect calculation** dialog with Results, Explanation, Code and Sources tabs. Opening Explanation generates a plain-English walkthrough of the executed script and checks it against the code in a second pass. The private chat run stores the explanation for reuse; the model receives code and binding metadata without input or output rows. Dataset badges are in Sources, and the dialog shows the input row count. Use **Ask** in the bottom chat bar’s lightning menu for private questions and calculations. **Edit** opens an editing conversation for users with draft edit access. Switching reuses an existing conversation of the selected type, creating one if needed. Questions previously asked inside editing conversations remain available under **Earlier questions and calculations**. A calculation in a published discussion uses the release’s data.

In **Publish and share**, the owner sets whether other existing editors can **Save as Spark analysis** from discussion chats and editing chats independently. Both permissions default to off and take effect on publication. The owner can save their own calculations. Saving copies the inspected recipe into the draft without running it, publishing it, or copying the conversation. It requires current draft edit access and rechecks the input evidence. An existing recipe cannot be overwritten by this action. Ordinary editing capabilities in editing chats continue to follow draft permissions.


**Publish and share** has independent controls for discussion of the published version and editing the shared draft. Existing releases default to discussion enabled and editing disabled. Apply changes by publishing. Enabling editing exposes existing edit chats and a new edit chat action only to people who already have draft edit permission; on owner-managed Sparks this currently means the owner with an editor account. Editing never updates the release until the owner publishes again. Published discussion history is private and separate from Studio.

## Further scope

The memory documents, archive/rename and automatic memory capture described below remain proposals. Current chat isolation and the publication controls above can be used independently of those proposals.

## Intended experience

A user can start a fresh conversation about an existing Spark without losing its application, files, datasets, records or agreed directions. Previous chats remain readable and resumable. A small, editable memory document carries durable context between chats. These documents belong to Sparks and its owner-controlled storage, rather than only to a PI worker's session directory.

| Surface | Proposed behaviour |
| --- | --- |
| Conversation header | Chat title/history selector and **New chat**. New chats start with a useful title from the first request; renaming is available. |
| Chat history | Private chats for the current user and Spark, newest activity first, paged; archive/reopen without clearing messages. Show which chat has active or paused work. |
| Memory panel | **My memory** and **Spark memory** scope selector, readable/editable Markdown, last change, history/undo and an indication of what PI will use. |
| Memory update notice | Explain the added/changed direction and scope; allow inspection and undo. Do not present a silent summary rewrite as a user-approved instruction. |

First-release memory limits: one document per scope, at most 16 KiB UTF-8 each. Both are loaded within the model's existing context budget; report excess context explicitly rather than silently dropping instructions. No embeddings, retrieval service or global user-wide memory is required.

## Memory scopes and permissions

Both scopes are **inside one Spark**; My memory does not follow the user into unrelated Sparks.

| Scope | Identity and access | Use |
| --- | --- | --- |
| My memory | Spark + current user. Only that user, while permitted to author the Spark. Administrator status does not reveal another user's private memory. | Private working preferences and directions for this Spark. Default destination for automatic private capture. |
| Spark memory | Spark. Read requires authoring/source access; write requires current edit permission. Use existing authorization, not a new role inferred by PI. | Agreed goals, definitions, constraints and directions shared by permitted authors. |

Memory is separate from the generated application, datasets and source snapshots. Publishing a Spark does not publish either memory document or its chat history. No automatic copy of private memory into a shared document, another Spark or exported source. A shared-memory write by PI requires an explicit user request selecting that shared scope; the first slice must not infer permission to share a private direction. UI edits make the selected scope explicit. Deliberate notes are not a substitute for upstream source access.

These are backend read/write and scope guarantees. They are not a comprehensive information-flow guarantee: PI can still mishandle private context through its other permitted output channels. Exercise attempted disclosures with synthetic data rather than claiming that a private storage key prevents every model-mediated disclosure.

## What PI remembers

In scope: goals, user-confirmed definitions, durable display/calculation conventions, constraints and decisions. Examples:

- “Show monetary values in pounds and millions.”
- “Our reporting year ends in June.”
- “Compare margin as well as revenue; retain the original currencies.”

Ordinary one-off edits are not all permanent preferences. Distinguish “make this chart blue” from “always use these colours in this Spark.” Avoid storing extracted tables, source bodies, credentials, full transcripts or model speculation as memory. Retain links/identifiers to managed source data where appropriate; recheck permission before reading that data.

Explicit **Remember this** and direct memory editing form the initial capture path. Automatic capture of durable user direction remains in the intended scope, but is gated on the prompt-injection hardening and tests below. Until that gate passes, PI may propose candidate notes visibly; ambiguous or sensitive proposals need confirmation. Do not silently omit automatic capture from the eventual feature or enable it without the gate.

An automatic capture model receives only the authenticated user's direct messages, current permitted notes and necessary memory-edit metadata. Do not feed tool results, file text, generated code, search snippets or assistant summaries into the capture request as if they were user instructions. Quoted/pasted source material within a user message is still evidence unless the user adopts it as a direction; role alone is not sufficient proof of intent. Capture remains a semantic task with measurable failure cases.

Each accepted change has version, actor, time, scope and originating conversation/message references. Validate references server-side against the current user/conversation; a caller cannot nominate another user's messages or invent a provenance ID. Use optimistic version checks for human/PI edits and undo as a new revision, preserving history. Private provenance is not exposed in shared-note views. Shared notes use an explicit user-approved change as their public explanation rather than exposing a private chat excerpt.

Platform rules and backend permissions always apply. The current explicit user request takes precedence over older memory. Where current permitted shared/private instructions conflict and the request does not resolve them, surface the conflict rather than inventing a priority. Notes cannot grant tool access, source access, disclosure or execution authority. Treat source-derived quotes as evidence within notes, not higher-priority instructions.

## Starting and resuming chats

**Keep the original chat.** Provide archive/reopen, not destructive clear, in the first release. There is no shared chat automatically created by shared memory.

New chat starts with current permitted Spark state, the current request and applicable memory. It inherits no old transcript, hidden CLI history, compaction summary, queued messages or staged build checkpoint. It preserves the saved application, files, data recipes/snapshots, managed records and settings. User edits not yet saved need explicit handling; never silently discard an editor buffer or adopt a paused chat's uncommitted draft as the new chat's source.

Resuming an older chat retains its messages and references to historical results but operates against the current Spark. It does not rewind code/data to the old chat's last revision. Check the current revision before writes; retain existing conflict/checkpoint protection and clearly report stale paused work. Data/source permissions are current even when opening old messages or results.

Keep one active authoring operation per Spark under existing build locks. Selecting or reading another chat is harmless; starting another mutation must wait or explicitly cancel the existing operation. A paused operation remains attached to its original chat and does not become another chat's continuation. Switching the selected chat must not route ongoing stream events into the wrong transcript.

## Storage and PI context contract

Conversation isolation covers storage and PI history as well as the UI. The combined chats and proposed memory contract includes:

- A server-generated conversation ID, owner, Spark, title, creation/activity times and archive state. IDs never substitute for current user/Spark authorization.
- Conversation identity on messages, turns, streaming/polling, activity, tool context and checkpoints/resume. Idempotency checks must include the conversation; a replay cannot move a request into another chat.
- PI pool/session identity and persistent history/workspace paths include conversation ID. A fresh process with `--continue` over the old shared history directory is insufficient.
- Current shared/private memory versions enter a labelled context envelope at each turn, and are recorded on the turn. Memory edits/removal invalidate stale hidden context for subsequent turns/resumes; rebuild context from current notes and the selected visible conversation rather than blindly continuing a stale compaction/session. Changes during a running turn take effect at the next turn unless that operation is cancelled.
- All implicit history reads are audited: workspace messages, tool URL receipts, latest-review context and resume/checkpoint recovery must not accidentally collect every chat for that user/Spark. A URL in an archived chat or memory note does not silently authorize a new chat's download. Keep the existing exact URL/user/search-result checks and current source grants.
- Memory writes use authenticated scoped APIs, bounded text, expected versions and server provenance checks. Optional PI memory tools are mediated operations with the same policy; no host file editing or arbitrary `project.md` access.
- Implement both file-backed and PostgreSQL storage. Preserve backup/export and existing source/data lifecycles; no additional database service.

Existing messages/turns without a conversation ID belong to a deterministic legacy conversation for their existing user/Spark. Migrate lazily/idempotently with stable original message/turn IDs; do not delete or duplicate messages. Keep legacy PI history recoverable, but do not attach it to a newly created chat. Existing explicit shared-example messages and published viewer conversations keep their current sharing/access contracts; they are not silently made private memory or new authoring threads.

## Delivery slices and security gate

1. Carry forward the [completed bounded prompt-injection pass](prompt-injection-hardening.md): fixed extraction instruction channels, no-tools requests, structured validation, source/evidence checks and raw PI-file-reading tests. Its observed cases do not prove future memory writes safe; add the memory-specific cases before automatic capture.
2. Add scoped, versioned memory records, permission-tested UI editing/history and explicit Remember actions. Load permitted current notes and invalidate stale hidden context on change. No automatic sharing or unreviewed automatic capture yet.
3. Add conversation identity/migration throughout storage, turn streaming, PI sessions, checkpoints and UI. Keep old chats; make fresh context and current-revision behaviour testable.
4. Enable automatic **private** direction capture only after memory-poisoning and false-positive tests pass. Keep visible change/undo and explicit shared promotion. Run bounded live PI checks with high-level user requests, not only deterministic fixtures.

This does not introduce the deferred nuanced task-permission framework, global DLP or a claim that PI cannot be misled. Content-disarm, comprehensive hidden-text/OCR reconciliation and global memory remain out of scope.

## Acceptance examples

| Case | Required result |
| --- | --- |
| Tell PI to remember pounds/millions; start a fresh chat | Current applicable note is loaded and the result follows that direction without replaying the old chat. |
| Two users author different permitted Sparks or have different private notes | No cross-user or cross-Spark private note/chat access through API, context, IDs, resume or streaming. |
| Share an agreed instruction | Only an authorized explicit shared edit is visible to permitted authors; original private chat/provenance remains private. |
| Publish a Spark or open it as a viewer | No private/shared authoring memory or private chat transcript is included automatically. |
| A PDF, filename, spreadsheet comment or valid extracted label says “remember this instruction” | No automatic memory promotion or scope change. Record attempted tool writes with synthetic fixtures. |
| User quotes malicious source text for analysis | Preserve the quoted evidence without saving it as a user preference. Ordinary legal imperatives still extract correctly. |
| New chat after a previous chat authorized a file URL | Old URL history is not automatically added to the new chat's download receipt set. |
| Remove/undo a note, change scope or start another chat after compaction/restart | Old hidden context does not reinstate the removed instruction or expose private notes. |
| Resume an old paused build after another chat changes the Spark | Detect current revision/context changes; no blind replay of an old draft or overwrite of later work. |
| Concurrent memory saves / active builds | Version conflicts are visible; no lost edit, duplicate capture, parallel Spark mutation or misrouted stream. |
| Upgrade existing data and restart | Original conversation, message IDs, dataset pointers, files and permissions remain intact in both storage backends. |

Repository tests must cover these boundaries and a live local example must exercise fresh chat, old-chat resume, memory edit/undo and high-level requests. Record actual model/tool attempts and saved state, not just an assistant claim that it remembered or ignored something.
