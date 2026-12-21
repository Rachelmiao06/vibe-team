const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')

test('three cups are for sale', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'site', 'cups.js'), 'utf8')
  assert.equal(text.match(/price:/g).length, 3)
})
