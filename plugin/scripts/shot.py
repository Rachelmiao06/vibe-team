#!/usr/bin/env python3
"""Take a picture of a project's live site for the panel. Opens only the public address, signed in to nothing.

Usage: shot.py /path/to/project <live commit>
"""
import base64
import fcntl
import json
import os
import re
import select
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone

from home import here, settings

# A Chrome or Chromium to take pictures with: the usual place on a Mac, else the first one on the PATH. '' when there is none.
CHROME = next((one for one in ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', *map(lambda name: shutil.which(name) or '', ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'))] if one and os.path.exists(one)), '')
SHOTS = here('panel', 'shots')
# A menu of live links the owner keeps, when their settings name one: {"links": "~/path/links.json"}.
LINKS = os.path.expanduser(settings().get('links') or '')


def run(argv, cwd=None, timeout=20):
    try:
        done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return done.stdout.strip() if done.returncode == 0 else ''
    except (OSError, subprocess.TimeoutExpired):
        return ''


def live_address(project):
    """The address in the owner's links menu for this repository, when they keep one, else the one GitHub lists."""
    remote = run(['git', 'remote', 'get-url', 'origin'], project)
    repo = re.search(r'github\.com[:/]([^/]+/[^/]+?)(?:\.git)?$', remote)
    if not repo:
        return ''
    try:
        groups = json.load(open(LINKS, encoding='utf-8'))['groups']
    except (OSError, ValueError, KeyError):
        groups = []
    for group in groups:
        for item in group.get('items', []):
            same = item.get('github', '').rstrip('/').lower().endswith('github.com/' + repo.group(1).lower())
            if same and 'github.com' not in item.get('url', '') and 'claude.ai' not in item['url'] and 'google.com' not in item['url']:
                return item['url']
    return run(['gh', 'repo', 'view', repo.group(1), '--json', 'homepageUrl', '--jq', '.homepageUrl'])


# Asked of the page itself, so a login that only appears once its code has run is seen too.
LOOK = r"""(() => {
  const seen = one => { const box = one.getBoundingClientRect(); return box.width > 1 && box.height > 1 && getComputedStyle(one).visibility !== 'hidden' }
  const all = what => [...document.querySelectorAll(what)].filter(seen)
  const enter = /^\s*(log|sign)[ -]?(in|on)\b|^\s*登录/i
  const asks = all('input[type=email], input[type=text], input[type=tel], input:not([type])').length > 0 || all('button, a, input[type=submit]').some(one => /^\s*(continue|log ?in|sign ?in) with\b/i.test(one.innerText || one.value || ''))
  const says = enter.test(document.title) || all('h1, h2').some(one => enter.test(one.innerText))
  return {
    status: performance.getEntriesByType('navigation')[0]?.responseStatus ?? 0,
    path: location.pathname,
    isLogin: all('input[type=password]').length > 0 || (says && asks) || /(^|\/)(log-?in|sign-?in|sso|sso-api)(\/|$)/i.test(location.pathname),
    isEmpty: !document.body || (!document.body.innerText.trim() && !all('img, svg, canvas, video, iframe').length),
  }
})()"""
SETTLE_S = 8
# Only for the tests on GitHub's own computers, where Chrome cannot start with its sandbox. Empty everywhere else.
EXTRA_FLAGS = []
SIZES = {'desktop': (1280, 800, 1), 'phone': (390, 844, 2)}


class Browser:
    """A Chrome of its own, with an empty profile, so it is signed in to nothing. Spoken to through a pipe: no port is opened."""

    def __init__(self, profile, seconds):
        self.until, self.left, self.count, self.session, self.heard = time.monotonic() + seconds, b'', 0, None, []
        pipes = [*os.pipe(), *os.pipe()]
        # Numbers above the two that Chrome uses, so that the shell can point 3 and 4 at them.
        # It has to be bash: the plain sh on Linux reads only one digit there.
        ask_out, self.ask, self.answer, answer_in = [fcntl.fcntl(one, fcntl.F_DUPFD_CLOEXEC, 10) for one in pipes]
        for one in pipes:
            os.close(one)
        try:
            self.chrome = subprocess.Popen(
                ['/bin/bash', '-c', f'exec "$0" "$@" 3<&{ask_out} 4>&{answer_in}', CHROME, '--headless=new', '--remote-debugging-pipe',
                 '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--mute-audio', '--disable-extensions', '--use-mock-keychain',
                 f'--user-data-dir={profile}', *EXTRA_FLAGS, 'about:blank'],
                pass_fds=(ask_out, answer_in), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError:
            os.close(self.ask)
            os.close(self.answer)
            raise
        finally:
            os.close(ask_out)
            os.close(answer_in)

    def hear(self, until):
        """The next thing Chrome says, or None when the time is up."""
        while b'\0' not in self.left:
            if not select.select([self.answer], [], [], max(0, until - time.monotonic()))[0]:
                return None
            more = os.read(self.answer, 1 << 20)
            if not more:
                raise OSError('Chrome closed')
            self.left += more
        one, self.left = self.left.split(b'\0', 1)
        return json.loads(one)

    def say(self, method, **params):
        self.count += 1
        line = {'id': self.count, 'method': method, 'params': params, **({'sessionId': self.session} if self.session else {})}
        os.write(self.ask, json.dumps(line).encode() + b'\0')
        while True:
            heard = self.hear(self.until)
            if heard is None:
                raise TimeoutError(method)
            if heard.get('id') == self.count:
                if 'error' in heard:
                    raise OSError(heard['error'].get('message'))
                return heard['result']
            self.heard.append((heard.get('method'), heard.get('params')))

    def wait(self, test, seconds):
        until = min(self.until, time.monotonic() + seconds)
        while not any(test(*one) for one in self.heard):
            heard = self.hear(until)
            if heard is None:
                return False
            self.heard.append((heard.get('method'), heard.get('params')))
        return True

    def close(self):
        os.close(self.ask)
        os.close(self.answer)
        self.chrome.terminate()
        try:
            self.chrome.wait(5)
        except subprocess.TimeoutExpired:
            self.chrome.kill()
            self.chrome.wait()


def photograph(browser, url, draft, size, is_evidence=False):
    width, height, scale = SIZES[size]
    target = browser.say('Target.createTarget', url='about:blank')['targetId']
    browser.session = browser.say('Target.attachToTarget', targetId=target, flatten=True)['sessionId']
    browser.say('Page.enable')
    browser.say('Page.setLifecycleEventsEnabled', enabled=True)
    browser.say('Emulation.setDeviceMetricsOverride', width=width, height=height, deviceScaleFactor=scale, mobile=size == 'phone')
    browser.heard.clear()
    gone = browser.say('Page.navigate', url=url)
    if gone.get('errorText'):
        return 'it could not be opened'
    if not browser.wait(lambda method, _: method == 'Page.loadEventFired', 20):
        return 'it took too long to open'
    # What a page fetches after it has opened, then what it fades in, or shows for a moment and takes away.
    browser.wait(lambda method, params: method == 'Page.lifecycleEvent' and params['name'] == 'networkIdle' and params['loaderId'] == gone.get('loaderId'), 6)
    browser.wait(lambda *_: False, SETTLE_S)
    picture = browser.say('Page.captureScreenshot', format='png')['data']
    # Looked at after the picture: a login that came up before it is still there now.
    page = browser.say('Runtime.evaluate', expression=LOOK, returnByValue=True)['result'].get('value')
    if not page:
        return 'it could not be read'
    # A test shows what was seen: a login or an error is then the very thing to show.
    if is_evidence:
        return save(draft, picture)
    if page['isLogin'] or page['status'] in (401, 403):
        return 'it asks for a login'
    if page['status'] in (404, 410):
        return 'this page is not there'
    if page['status'] >= 400:
        return f"the page gave an error ({page['status']})"
    if page['isEmpty']:
        return 'the page came up empty'
    asked = re.sub(r'^https?://[^/?#]+|[?#].*$', '', url).strip('/')
    if asked and page['path'].strip('/') == '':
        return 'it sent the visitor to the front page instead'
    return save(draft, picture)


def save(draft, picture):
    with open(draft, 'wb') as out:
        out.write(base64.b64decode(picture))
    return ''


def take(url, draft, size='desktop', is_evidence=False):
    """Saves a picture of an address as a stranger sees it. '' when it worked, else why there is none. As evidence, whatever came up."""
    if not CHROME:
        return 'Chrome is not on this computer'
    profile = tempfile.mkdtemp(prefix='vibe-shot-')
    browser = None
    try:
        browser = Browser(profile, 45)
        return photograph(browser, url, draft, size, is_evidence)
    except TimeoutError:
        return 'it took too long to open'
    except (OSError, ValueError, KeyError):
        return 'the picture could not be taken'
    finally:
        if browser:
            browser.close()
        shutil.rmtree(profile, ignore_errors=True)


def main():
    project, sha = os.path.expanduser(sys.argv[1]), sys.argv[2]
    name = os.path.basename(project.rstrip('/'))
    url = live_address(project)
    if not url.startswith('https://') or not CHROME:
        print(json.dumps({'isNew': False, 'why': 'no live address'}))
        return
    os.makedirs(SHOTS, exist_ok=True)
    file = f'{name}.png'
    target = os.path.join(SHOTS, file)
    with tempfile.TemporaryDirectory() as folder:
        draft = os.path.join(folder, 'shot.png')
        why = take(url, draft)
        if why:
            print(json.dumps({'isNew': False, 'why': why}))
            return
        run(['sips', '-Z', '900', draft])
        with open(draft, 'rb') as source, open(target + '.tmp', 'wb') as out:
            out.write(source.read())
        os.replace(target + '.tmp', target)
    info = {'url': url, 'at': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'sha': sha, 'file': file}
    with open(os.path.join(SHOTS, f'{name}.json'), 'w', encoding='utf-8') as out:
        json.dump(info, out)
    print(json.dumps({'isNew': True, **info}))


if __name__ == '__main__':
    main()
