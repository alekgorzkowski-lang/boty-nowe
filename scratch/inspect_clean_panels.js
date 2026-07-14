const fs = require('fs');
const content = fs.readFileSync('scratch/index_html_original_clean.html', 'utf8');

const panels = [];
let idx = 0;
while (true) {
  const panelStart = content.indexOf('<div class="tab-panel', idx);
  if (panelStart === -1) break;
  
  const idMatch = content.substring(panelStart, panelStart + 100).match(/id="([^"]+)"/);
  const panelId = idMatch ? idMatch[1] : 'unknown';
  
  // Find h2 inside panel
  const h2Start = content.indexOf('<h2>', panelStart);
  const h2End = content.indexOf('</h2>', h2Start);
  const h2Text = h2Start !== -1 && h2End !== -1 && h2Start < panelStart + 200 ? content.substring(h2Start + 4, h2End) : 'no-h2';
  
  panels.push({ id: panelId, h2: h2Text, index: panelStart });
  idx = panelStart + 1;
}

console.log('Original Panels:', panels);
