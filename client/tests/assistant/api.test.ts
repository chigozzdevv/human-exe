import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apiOrigin, parseApiOrigin } from '../../src/api.ts'

test('API requests stay relative by default and accept a separate HTTPS origin', () => {
  assert.equal(apiOrigin, '')
  assert.equal(parseApiOrigin(), '')
  assert.equal(parseApiOrigin('https://api.example/'), 'https://api.example')
  assert.equal(parseApiOrigin('https://api.example:8080'), 'https://api.example:8080')
})

test('only development can point the API at HTTP loopback', () => {
  assert.equal(parseApiOrigin('http://localhost:8787', true), 'http://localhost:8787')
  assert.throws(() => parseApiOrigin('http://localhost:8787'))
  assert.throws(() => parseApiOrigin('http://api.example', true))
})

test('invalid API origins cannot redirect requests or embed credentials', () => {
  for (const bad of ['/api', 'http://api.example', 'https://api.example/path', 'https://api.example?x',
    'https://api.example#x', 'https://user:pass@api.example', 'blob:https://api.example/id'])
    assert.throws(() => parseApiOrigin(bad), TypeError)
})
