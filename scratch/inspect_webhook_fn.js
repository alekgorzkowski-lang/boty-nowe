const fs = require('fs');
const readline = require('readline');

const fileStream = fs.createReadStream('C:\\Users\\szczur\\.gemini\\antigravity-ide\\brain\\f52967e1-cb39-486a-ad27-7f338381e2f3\\.system_generated\\logs\\transcript_full.jsonl');
const rl = readline.createInterface({
  input: fileStream,
  crlfDelay: Infinity
});

rl.on('line', (line) => {
  if (line.includes('sendWebhookReport') && line.includes('function')) {
    const idx = line.indexOf('sendWebhookReport');
    console.log('Found function:', line.substring(idx - 100, idx + 300));
  }
});
