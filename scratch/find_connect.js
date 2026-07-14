const fs = require('fs');
const lines = fs.readFileSync('src/main.js', 'utf8').split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('connect(') || lines[i].includes('connect()')) {
    console.log(`${i+1}: ${lines[i].trim()}`);
  }
}
