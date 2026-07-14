const fs = require('fs');
const lines = fs.readFileSync('src/main.js', 'utf8').split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('class BotInstance') || lines[i].includes('class BotManager') || lines[i].includes('botInstances') || lines[i].includes('mimic')) {
    console.log(`${i+1}: ${lines[i].trim()}`);
  }
}
