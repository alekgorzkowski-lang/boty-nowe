const fs = require('fs');
const lines = fs.readFileSync('src/index.html', 'utf8').split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('data-tab="accounts"') || lines[i].includes('tab-panel') && lines[i].toLowerCase().includes('kont')) {
    console.log(`${i+1}: ${lines[i].trim()}`);
  }
}
