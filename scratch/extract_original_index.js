const fs = require('fs');
const readline = require('readline');

const fileStream = fs.createReadStream('C:\\Users\\szczur\\.gemini\\antigravity-ide\\brain\\f52967e1-cb39-486a-ad27-7f338381e2f3\\.system_generated\\logs\\transcript_full.jsonl');
const rl = readline.createInterface({
  input: fileStream,
  crlfDelay: Infinity
});

rl.on('line', (line) => {
  try {
    const obj = JSON.parse(line);
    if (obj.type === 'VIEW_FILE' && obj.content && obj.content.includes('tab-connection')) {
      console.log(`Found index.html content at step ${obj.step_index}`);
      fs.writeFileSync(`scratch/index_html_original_step_${obj.step_index}.txt`, obj.content);
    }
  } catch (e) {}
});
