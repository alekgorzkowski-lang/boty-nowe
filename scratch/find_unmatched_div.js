const fs = require('fs');
const content = fs.readFileSync('src/index.html', 'utf8');

const lines = content.split('\n');
let stack = [];

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  let pos = 0;
  
  while (true) {
    const nextOpen = line.indexOf('<div', pos);
    const nextClose = line.indexOf('</div', pos);
    
    if (nextOpen === -1 && nextClose === -1) break;
    
    if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
      const sub = line.substring(nextOpen, nextOpen + 120).trim().replace(/\r?\n/g, ' ');
      stack.push({ line: i + 1, tag: sub });
      pos = nextOpen + 4;
    } else {
      if (stack.length === 0) {
        console.log(`Error: Extra closing div at line ${i + 1}`);
      } else {
        stack.pop();
      }
      pos = nextClose + 5;
    }
  }
}

console.log('Unclosed divs left at the end of the file:');
stack.forEach(s => console.log(`  Line ${s.line}: ${s.tag}`));
