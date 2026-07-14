const fs = require('fs');
const lines = fs.readFileSync('src/index.html', 'utf8').split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('.bot-console') || lines[i].includes('bot-console')) {
    console.log(`${i+1}: ${lines[i].trim()}`);
  }
}
