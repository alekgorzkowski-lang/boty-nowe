const fs = require('fs');
const content = fs.readFileSync('src/index.html', 'utf8');
const lines = content.split('\n');

let path = [];

// Pre-populate stack up to line 1730
for (let i = 0; i < 1730; i++) {
  const line = lines[i];
  let pos = 0;
  while (true) {
    const nextOpen = line.indexOf('<div', pos);
    const nextClose = line.indexOf('</div', pos);
    
    if (nextOpen === -1 && nextClose === -1) break;
    
    if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
      const sub = line.substring(nextOpen, nextOpen + 60).trim().replace(/\r?\n/g, ' ');
      path.push({ line: i + 1, tag: sub });
      pos = nextOpen + 4;
    } else {
      path.pop();
      pos = nextClose + 5;
    }
  }
}

console.log('Pre-populated stack size:', path.length);
path.forEach(d => console.log(`  Line ${d.line}: ${d.tag}`));

console.log('\n--- Tracing from line 1731 to 1770 ---');
for (let i = 1730; i < 1770; i++) {
  const line = lines[i];
  let pos = 0;
  let changes = [];
  
  while (true) {
    const nextOpen = line.indexOf('<div', pos);
    const nextClose = line.indexOf('</div', pos);
    
    if (nextOpen === -1 && nextClose === -1) break;
    
    if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
      const sub = line.substring(nextOpen, nextOpen + 60).trim().replace(/\r?\n/g, ' ');
      path.push({ line: i + 1, tag: sub });
      changes.push(`+ ${sub}`);
      pos = nextOpen + 4;
    } else {
      const popped = path.pop();
      changes.push(`- ${popped ? popped.tag : 'undefined'}`);
      pos = nextClose + 5;
    }
  }
  
  console.log(`Line ${i + 1}: ${line.trim()} | Changes: ${changes.join(', ')} | Stack: ${path.length}`);
}
