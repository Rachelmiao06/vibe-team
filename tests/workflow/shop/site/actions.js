const say = text => { document.getElementById('said').textContent = text }
const ACTIONS = {
  save: cup => { localStorage.setItem('saved', JSON.stringify([...new Set([...savedIds(), cup])])); say('Saved.') },
  remove: cup => { localStorage.setItem('saved', JSON.stringify(savedIds().filter(id => id !== cup))); drawSaved(); say('Removed.') },
  copy: () => { navigator.clipboard?.writeText(document.getElementById('email').textContent); say('Email address copied.') },
}

for (const control of document.querySelectorAll('button[data-action]')) {
  control.addEventListener('click', () => ACTIONS[control.dataset.action](control.dataset.cup))
}
