const fs = require('fs');
const lines = fs.readFileSync('scratch/index_html_original_step_61.txt', 'utf8').split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('class="tab-panel"') || lines[i].includes('class="tab-panel active"')) {
    console.log(`Line ${i+1}: ${lines[i].trim()}`);
  }
}
