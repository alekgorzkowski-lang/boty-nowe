const fs = require('fs');
const lines = fs.readFileSync('src/main.js', 'utf8').split('\n');
for (let i = 3850; i <= 3940; i++) {
  console.log(`${i}: ${JSON.stringify(lines[i-1])}`);
}
