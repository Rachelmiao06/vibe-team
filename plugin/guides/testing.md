# Testing with test users

1. Start the site: a local run of the branch, or a preview.
2. Pick who fits the change. One tester for a small change, two or three for a new page. The whole cast (Maya, Sam, Lin, Omar, Ivy) only when Rachel asks for a full test. Noor, with traces, only when the scan says the project uses AI (ai.has).
3. Call "vibe-team:tester" once per persona, in parallel: the project path, the URL, ONE persona (name, personality, method), and which pages changed, so nobody walks the whole site for one button. As they start, send a report with every tester "running" and no failures, and send it again as each one answers ("done", with found): the page shows them at work.
4. Merge the findings into failure modes: the same problem from several testers is one row, with a count and their names. Rank by count, then severity. Send the whole report with mcp__vibe-team__test_report; every call replaces it, so send every row each time.
5. A tester that answered "Could not test" found nothing: give it the status "could-not-test", never fill in for it. When all have answered, put what nobody tried in notChecked.
6. Fix the failures on a branch with a pull request (status "fixing"). Re-run only the failing step, yourself when a script or one look can settle it. Then "fixed", or "needs-you" when it is her decision or the fix did not hold.
