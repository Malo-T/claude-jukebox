// plugin.json, package.json and its lockfile must carry the same version, or installed plugins miss updates.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const read = file => require(path.join(__dirname, '..', file));

test('plugin.json, package.json and package-lock.json share one version', () => {
    const plugin = read('.claude-plugin/plugin.json').version;
    assert.strictEqual(read('package.json').version, plugin);
    assert.strictEqual(read('package-lock.json').version, plugin);
    assert.strictEqual(read('package-lock.json').packages[''].version, plugin);
});
