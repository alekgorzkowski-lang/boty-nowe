const fs = require('fs');
const lines = fs.readFileSync('src/index.html', 'utf8').split('\n');

let found = false;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('bot-grid') || lines[i].includes('bot-card')) {
    console.log(`${i+1}: ${lines[i].trim()}`);
  }
}
