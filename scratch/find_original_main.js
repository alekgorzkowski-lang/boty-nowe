const fs = require('fs');
const readline = require('readline');

const fileStream = fs.createReadStream('C:\\Users\\szczur\\.gemini\\antigravity-ide\\brain\\f52967e1-cb39-486a-ad27-7f338381e2f3\\.system_generated\\logs\\transcript_full.jsonl');
const rl = readline.createInterface({
  input: fileStream,
  crlfDelay: Infinity
});

let largest = 0;
let largestContent = '';

rl.on('line', (line) => {
  if (line.includes('main.js')) {
    // Try to search for any JSON structures inside
    try {
      const obj = JSON.parse(line);
      // Check tool_calls or response contents
      const checkText = (text) => {
        if (text && text.length > largest && text.includes('createWindow') && text.includes('mineflayer')) {
          largest = text.length;
          largestContent = text;
        }
      };

      checkText(obj.content);
      if (obj.tool_calls) {
        for (const tc of obj.tool_calls) {
          if (tc.arguments) {
            checkText(tc.arguments.CodeContent);
          }
        }
      }
    } catch (e) {}
  }
});

rl.on('close', () => {
  console.log(`Largest content found: ${largest} characters`);
  if (largestContent) {
    fs.writeFileSync('scratch/extracted_main.js', largestContent);
  }
});
