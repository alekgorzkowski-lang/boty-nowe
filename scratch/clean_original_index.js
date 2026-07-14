const fs = require('fs');
const content = fs.readFileSync('scratch/index_html_original_step_61.txt', 'utf8');

// Strip line numbers prefix (e.g., "1391:  <code>..." -> " <code>...")
const cleanLines = content.split('\n').map(line => {
  const match = line.match(/^\d+:\s?(.*)$/);
  return match ? match[1] : line;
});

fs.writeFileSync('scratch/index_html_original_clean.html', cleanLines.join('\n'));
console.log('Successfully cleaned original index.html');
