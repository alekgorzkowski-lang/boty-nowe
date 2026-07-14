const fs = require('fs');
const lines = fs.readFileSync('src/index.html', 'utf8').split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('Panel Sterowania') || lines[i].includes('Panel Sterowania Botami')) {
    console.log(`${i+1}: ${lines[i].trim()}`);
  }
}
