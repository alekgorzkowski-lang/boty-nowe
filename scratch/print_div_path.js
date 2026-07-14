const fs = require('fs');
const content = fs.readFileSync('src/index.html', 'utf8');

const lines = content.split('\n');
let path = [];

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  
  let pos = 0;
  while (true) {
    const nextOpen = line.indexOf('<div', pos);
    const nextClose = line.indexOf('</div', pos);
    
    if (nextOpen === -1 && nextClose === -1) break;
    
    if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
      const sub = line.substring(nextOpen, nextOpen + 120);
      const idMatch = sub.match(/id="([^"]+)"/) || sub.match(/class="([^"]+)"/);
      const name = idMatch ? idMatch[1] : 'div';
      
      path.push({ line: i + 1, name: name });
      
      if (name.includes('main-content')) {
        console.log('Open divs stack at main-content:');
        path.forEach(d => console.log(`  Line ${d.line}: ${d.name}`));
      }
      
      pos = nextOpen + 4;
    } else {
      path.pop();
      pos = nextClose + 5;
    }
  }
}
