const fs = require('fs');
const content = fs.readFileSync('src/index.html', 'utf8');
const lines = content.split('\n');

let path = [];

for (let i = 1730; i < 1770; i++) {
  const line = lines[i];
  let pos = 0;
  
  let changes = [];
  while (true) {
    const nextOpen = line.indexOf('<div', pos);
    const nextClose = line.indexOf('</div', pos);
    
    if (nextOpen === -1 && nextClose === -1) break;
    
    if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
      const sub = line.substring(nextOpen, nextOpen + 60).trim();
      path.push(sub);
      changes.push(`+ ${sub}`);
      pos = nextOpen + 4;
    } else {
      const popped = path.pop();
      changes.push(`- ${popped}`);
      pos = nextClose + 5;
    }
  }
  
  console.log(`Line ${i + 1}: ${line.trim()} | Changes: ${changes.join(', ')} | Stack: ${path.length}`);
}
