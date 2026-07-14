const fs = require('fs');
const content = fs.readFileSync('src/index.html', 'utf8');

const lines = content.split('\n');
let openDivs = [];

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  
  // Find all <div or </div
  let pos = 0;
  while (true) {
    const nextOpen = line.indexOf('<div', pos);
    const nextClose = line.indexOf('</div', pos);
    
    if (nextOpen === -1 && nextClose === -1) break;
    
    if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
      // Find class or id
      const sub = line.substring(nextOpen, nextOpen + 120);
      const idMatch = sub.match(/id="([^"]+)"/) || sub.match(/class="([^"]+)"/);
      const name = idMatch ? idMatch[1] : 'div';
      
      openDivs.push({ line: i + 1, name: name });
      pos = nextOpen + 4;
    } else {
      if (openDivs.length === 0) {
        console.log(`Unmatched closing div at line ${i + 1}`);
      } else {
        openDivs.pop();
      }
      pos = nextClose + 5;
    }
  }
}

console.log('Remaining open divs:', openDivs.length);
openDivs.forEach(d => console.log(`  Line ${d.line}: ${d.name}`));
