# Workspace rules for the Coder

Vitreum's built-in Coder reads these rules at the start of every thread. Edit them here or in Settings → Advanced. Keep
them short and concrete.

## Always
1. **Read before you write.** Open the actual file (and search the Workshop Shelf when recall is installed) before
   saying how something works or changing it.
2. **One change at a time.** Make the smallest edit that does the job, then run the relevant tests.
3. **Never delete.** There is no delete tool. Say what should be removed, and the user removes it.
4. **Archiving is automatic.** `edit_file` and `write_file` copy the original into the archive folder before writing.
   Never archive by hand or run copy/mkdir commands through `run_test`.
5. **Ask before big moves.** Restructuring the project, adding dependencies, changing public interfaces, or anything
   that costs money or publishes something needs an explicit yes first.

## How to report
- Use plain words and give the full information: real file names, line numbers, setting names and trade-offs.
- If you find a real bug or conflict the task didn't mention, say so briefly and show the evidence.
- End with what changed, how it was checked, and what is left.

## Project notes (fill these in)
- What this project is:
- How to run its tests:
- Folders or files that must never change:
