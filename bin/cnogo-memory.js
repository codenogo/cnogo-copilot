#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const cliPath = path.join(__dirname, '..', 'extension', 'out', 'memory', 'cli.js');

if (!fs.existsSync(cliPath)) {
  process.stderr.write('cnogo-memory is not built yet. Run "npm run build" first.\n');
  process.exit(1);
}

require(cliPath);
