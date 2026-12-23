"""Small what-happens-when questions for the Structure page, answered only from what the scan read.

A scene: a question, one or two conditions to change, and the outcome for each combination. `is` says whether it works,
fails or is unknown. `assumes` names what the scan takes for granted. `change` is the change it suggests previewing.
Questions the scan cannot answer are left out: a chat reads the code for those (the explore tool).
"""


def scene(question, name, options, outcomes, change=None, assumes=''):
    """One condition. outcomes: for each option (is, title, text, where)."""
    return {'question': question, 'conditions': [{'name': name, 'options': list(options)}],
            'outcomes': [{'when': [at], 'is': kind, 'title': title, 'text': text, 'where': where} for at, (kind, title, text, where) in enumerate(outcomes)],
            'assumes': assumes, 'change': {'label': change[0], 'wish': change[1]} if change else None}


def add_scenes(parts, kind, is_for_others=False, syncs=False, is_local=False):
    """Puts its scenes with each part. syncs: something in the code sends the saved data elsewhere. is_local: a website that keeps its data in the browser only."""
    found = {part['id']: part for part in parts}
    facts = {fact['text']: fact for part in parts for fact in part['facts'] or []}
    of = lambda text: facts.get(text, {}).get('is')
    where = lambda key: next(iter(found.get(key, {}).get('where') or []), '')
    is_site = kind == 'website'
    # A fact answers for the outcome: true works, false fails, and what is not known stays unknown.
    says = lambda text, yes, no, unknown, at='': (('works', *yes, at) if of(text) else ('fails', *no, at) if of(text) is False else ('unknown', *unknown, at))
    scenes = {}

    if 'data' in found and (not is_site or is_local) and not syncs:
        here, there = {'website': ('This browser', 'Another browser'), 'phone': ('This phone', 'Another phone'), 'extension': ('This browser', 'Another browser')}.get(kind, ('This Mac', 'Another Mac'))
        device = here.split()[-1]
        scenes['data'] = [scene('Where can I open my saved data?', 'Device', (here, there), [
            ('works', 'Data available', f'It is read from storage on this {device}.', where('data')),
            ('fails', 'Data unavailable', f'It is stored only on the original {device}.', where('data')),
        ], ('Preview cloud sync', f'Sync my saved data, so I can open it {"in" if device == "browser" else "on"} another {device}.'), 'Nothing else copies the data to another browser.' if is_site else 'No other service, such as iCloud Drive, copies the files.')]
    if 'data' in found and is_site and 'A database backup has been restored as a test' in facts:
        scenes['data'] = [scene('What happens if saved data is deleted by mistake?', 'Backup', ('With a backup', 'Without a backup'), [
            ('works', 'Data recovered', 'You restore the database from the backup. Changes made after the backup are lost.', ''),
            ('fails', 'Data lost', 'The database holds the only copy.', ''),
        ], ('Preview database backups', 'Back up the database automatically, and test restoring it.'),
            'The backup restores correctly.' + ('' if of('A database backup has been restored as a test') else ' Whether this project has a working one is unverified.'))]
    if 'screens' in found and is_site:
        scenes['screens'] = [scene('What does a visitor see?', 'Situation', ('Page works', 'Wrong address', 'Page crashes'), [
            ('works', 'The page', 'It loads normally.', ''),
            says('Unknown addresses show a not-found page', ('Your not-found page', 'It matches the rest of the site.'), ('A default error page', 'It does not look like your site and has no link back.'), ('Unknown', 'The scan could not tell.')),
            says('Crashes show an error page', ('Your error page', 'It matches the rest of the site.'), ('A default error page', 'It shows a generic error message instead of your own page.'), ('Unknown', 'The scan could not tell.')),
        ], None if of('Crashes show an error page') and of('Unknown addresses show a not-found page') else ('Preview error pages', 'Add an error page and a not-found page.'))]
    if 'safety' in found and 'Requests are rate limited' in facts:
        scenes['safety'] = [scene('What happens if one visitor sends too many requests?', 'Traffic', ('Normal use', 'Too many requests'), [
            ('works', 'Requests answered', 'The backend handles each one.', ''),
            says('Requests are rate limited', ('Extra requests refused', 'The backend stops answering above a limit.'), ('Every request is processed', 'No limit was found in the code. Paid services can charge for each request.'), ('Unknown', 'The scan could not tell.')),
        ], None if of('Requests are rate limited') else ('Preview rate limiting', 'Limit how many requests one visitor can send.'))]
    if 'checks' in found and is_site:
        runs = of('Every change is built automatically') or of('Tests run on every change')
        failed = says('Failed checks block merging', ('Merge blocked', 'GitHub requires the checks to pass.'), ('Merge still allowed', 'GitHub shows the failure, but does not block the merge.'), ('Unknown', 'GitHub does not say whether main is protected.'))
        scenes['checks'] = [scene('Can a change with a problem be merged?', 'Automated checks', ('Pass', 'Fail'), [
            ('works', 'Merge allowed', 'No check found a problem.', ''), failed], None if of('Failed checks block merging') else ('Preview merge protection', 'Block merging into main when an automated check fails.'))] if runs else []
    if 'checks' in found and not is_site and of('Automated tests exist'):
        runs = facts['Tests run on every change']
        scenes['checks'] = [scene('Is a mistake found before it is merged?', 'The mistake is in code that', ('Has a test', 'Has no test'), [
            ('works', 'Mistake reported', 'The tests run on every pull request, and the one that covers it fails.', where('checks')) if runs['is'] else ('fails', 'Found only by hand', 'The tests exist, but do not run on pull requests.', where('checks')),
            ('fails', 'Mistake not reported', 'The tests pass, because none of them covers it.', ''),
        ], None if runs['is'] else ('Preview automated test runs', 'Run the tests on every pull request.'), 'The test checks the right result.')]
    if 'jobs' in found and 'Failed background jobs are reported' in facts:
        scenes['jobs'] = [scene('What happens if a background job fails?', 'Job', ('Succeeds', 'Fails'), [
            ('works', 'Data updated', 'The app shows the new data.', where('jobs')),
            says('Failed background jobs are reported', ('Failure reported', 'The run is marked as failed.'), ('Failure hidden', 'The run is marked as successful, and the app keeps the old data.'), ('Unknown', 'The code does not show whether a failure is reported.'), where('jobs')),
        ], None if of('Failed background jobs are reported') else ('Preview failure reports', 'Report every failed background job.'))]
    if 'watching' in found:
        scenes['watching'] = [scene('How do I learn about an error?', 'Who sees it', ('Me', 'A visitor'), [
            ('works', 'You see it yourself', 'It appears while you use the app.', ''),
            says('Errors send an alert', ('You get an alert', 'An error service reports it.', ), ('You are not told', 'No error alerts were found in the code.'), ('Unknown', 'The scan could not tell.'), where('watching')),
        ], None if of('Errors send an alert') else ('Preview error alerts', 'Send me an alert when the app has an error.'))]
    if 'hosting' in found and not is_site and not is_for_others:
        scenes['hosting'] = [scene('Who can use this project?', 'Person', ('Me', 'Someone else'), [
            ('works', 'Available', 'It runs on your Mac.', ''),
            ('fails', 'Not available', 'No public version was found.', ''),
        ], ('Preview a public version', 'Publish a version that other people can install.'))]
    for key, held in scenes.items():
        if held:
            found[key]['scenes'] = held
    return parts
