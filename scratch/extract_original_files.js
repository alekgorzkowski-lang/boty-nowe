const fs = require('fs');
const readline = require('readline');

const fileStream = fs.createReadStream('C:\\Users\\szczur\\.gemini\\antigravity-ide\\brain\\f52967e1-cb39-486a-ad27-7f338381e2f3\\.system_generated\\logs\\transcript_full.jsonl');
const rl = readline.createInterface({
  input: fileStream,
  crlfDelay: Infinity
});

let mainJsViews = [];
let indexHtmlViews = [];

rl.on('line', (line) => {
  try {
    const obj = JSON.parse(line);
    
    // Find view_file calls or tool responses for main.js and index.html
    if (obj.tool_calls) {
      for (const tc of obj.tool_calls) {
        if (tc.name === 'view_file') {
          const path = tc.arguments.AbsolutePath || '';
          if (path.includes('main.js')) {
            mainJsViews.push({ step: obj.step_index, start: tc.arguments.StartLine, end: tc.arguments.EndLine });
          } else if (path.includes('index.html')) {
            indexHtmlViews.push({ step: obj.step_index, start: tc.arguments.StartLine, end: tc.arguments.EndLine });
          }
        }
      }
    }
    
    // Capture content from VIEW_FILE steps
    if (obj.type === 'VIEW_FILE') {
      const content = obj.content || '';
      if (content.includes('const { app, BrowserWindow, ipcMain }') || content.includes('ConfigManager')) {
        console.log(`Step ${obj.step_index}: Found main.js content segment`);
        fs.writeFileSync(`scratch/main_js_step_${obj.step_index}.txt`, content);
      }
      if (content.includes('<!DOCTYPE html>') && content.includes('bot-slots-container')) {
        console.log(`Step ${obj.step_index}: Found index.html content segment`);
        fs.writeFileSync(`scratch/index_html_step_${obj.step_index}.txt`, content);
      }
    }
  } catch (e) {}
});

rl.on('close', () => {
  console.log('Main.js views:', mainJsViews);
  console.log('Index.html views:', indexHtmlViews);
});
