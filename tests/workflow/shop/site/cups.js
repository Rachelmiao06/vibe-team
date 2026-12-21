const CUPS = [{ id: 'moss', name: 'Moss cup', price: 24 }, { id: 'sea', name: 'Sea cup', price: 28 }, { id: 'clay', name: 'Clay cup', price: 22 }]
const savedIds = () => JSON.parse(localStorage.getItem('saved') ?? '[]')
const row = (cup, action, label) => `<li><span>${cup.name} · $${cup.price}</span><a class="btn" tabindex="0" role="button" data-action="${action}" data-cup="${cup.id}">${label}</a></li>`

const cups = document.getElementById('cups')
if (cups) cups.innerHTML = CUPS.map(cup => row(cup, 'save', 'Save')).join('')

const saved = document.getElementById('saved')
const drawSaved = () => {
  if (!saved) return
  const list = CUPS.filter(cup => savedIds().includes(cup.id))
  saved.innerHTML = list.map(cup => row(cup, 'remove', 'Remove')).join('') || '<li>No saved cups.</li>'
}
drawSaved()
