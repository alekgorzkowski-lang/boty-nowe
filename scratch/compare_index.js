const fs = require('fs');
const content = fs.readFileSync('scratch/index_html_original_step_61.txt', 'utf8');

// Find the tabs nav and panel connection
const startIdx = content.indexOf('<div class="tabs-nav">');
const endIdx = content.indexOf('<!-- TAB: AUTOMATION -->');

if (startIdx !== -1 && endIdx !== -1) {
  console.log(content.substring(startIdx, endIdx));
} else {
  console.log('Not found!');
}
