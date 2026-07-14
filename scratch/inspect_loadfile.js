const fs = require('fs');
const lines = fs.readFileSync('src/main.js', 'utf8').split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('loadFile') || lines[i].includes('loadURL')) {
    console.log(`${i+1}: ${lines[i].trim()}`);
  }
}
