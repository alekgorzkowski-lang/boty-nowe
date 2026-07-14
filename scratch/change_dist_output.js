const fs = require('fs');
let content = fs.readFileSync('src/electron-builder.yaml', 'utf8');

// Replace output dir to build outside src
content = content.replace('output: dist4', 'output: ../dist4');
fs.writeFileSync('src/electron-builder.yaml', content, 'utf8');
console.log('Successfully updated electron-builder.yaml output directory');
