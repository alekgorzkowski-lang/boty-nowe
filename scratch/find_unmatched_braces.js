const fs = require('fs');
const content = fs.readFileSync('src/main.js', 'utf8');

let braces = [];
let parentheses = [];
let brackets = [];

const lines = content.split('\n');

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  for (let j = 0; j < line.length; j++) {
    const char = line[j];
    if (char === '{') {
      braces.push({ line: i + 1, col: j + 1 });
    } else if (char === '}') {
      if (braces.length === 0) {
        console.log(`Unmatched } at line ${i + 1}, col ${j + 1}`);
      } else {
        braces.pop();
      }
    } else if (char === '(') {
      parentheses.push({ line: i + 1, col: j + 1 });
    } else if (char === ')') {
      if (parentheses.length === 0) {
        console.log(`Unmatched ) at line ${i + 1}, col ${j + 1}`);
      } else {
        parentheses.pop();
      }
    }
  }
}

console.log(`Open braces remaining: ${braces.length}`);
if (braces.length > 0) {
  console.log('Unclosed { starting at:');
  braces.forEach(b => console.log(`  Line ${b.line}, Col ${b.col}: ${lines[b.line - 1].trim().substring(0, 40)}`));
}
