---
name: resources-add-subject
description: Add a Cambridge A Level subject to Sylf Resources end to end — download its past papers, upload and publish them, write its syllabus tree, segment and tag a question bank, and turn on its worksheet generator. Use when the owner asks to add a subject, its past papers, its question bank or its worksheets.
---

# Add a subject to Resources

Follow [the runbook](../../../documentation/resources/ADDING-A-SUBJECT.md) in order; it holds every command, the known segmenter pitfalls and the checks. The design behind it is in [the Resources README](../../../documentation/resources/README.md).

The owner has given standing permission to run every step, the paid tagging and review included, when they ask for a subject. Keep the task list current with one step per runbook section.

Non-negotiables while doing it:

- Secrets stay in `.env.local`: never print, echo or pass them in a tool parameter; never commit `.env.local` or a PDF.
- Local and production share one database. Do not publish or deploy a syllabus tree before its bank is loaded and tagged, because the builder appears as soon as the tree is registered.
- Syllabus ids and `SKILLS` are append-only once anything is tagged.
- Segmentation fixes go in `lib/resources/segment/` and stay subject-neutral, with a test.
- 8 GB of RAM: one heavy script at a time, long ones in the background, Vitest with `--maxWorkers=1 --exclude ".claude/**"`.
- Never open `/focus` on the owner's account.
- Add the subject to the runbook's "Subjects so far" table and any new pitfall to its table when done.
