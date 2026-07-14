const fs = require('fs');
const content = fs.readFileSync('src/index.html', 'utf8');
const lines = content.split('\n');

for (let i = 1735; i <= 1770; i++) {
  console.log(`${i+1}: ${lines[i].trim()}`);
}
