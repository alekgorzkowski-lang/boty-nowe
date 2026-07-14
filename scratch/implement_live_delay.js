const fs = require('fs');

// 1. Update src/main.js
let mainContent = fs.readFileSync('src/main.js', 'utf8');

// Update executeCommandForAll to execute simultaneously when currentCommandDelay is 0
const oldExecuteCommand = `async function executeCommandForAll(command) {
  const bots = Array.from(botInstances.values());
  if (bots.length === 0) {
    Logger.error('Brak uruchomionych botów do wykonania komendy');
    return;
  }
  
  Logger.action(\`Rozpoczynam sekwencyjne wykonywanie komendy dla \${bots.length} botów z opóźnieniem \${currentCommandDelay}s\`);
  
  for (let i = 0; i < bots.length; i++) {`;

const newExecuteCommand = `async function executeCommandForAll(command) {
  const bots = Array.from(botInstances.values());
  if (bots.length === 0) {
    Logger.error('Brak uruchomionych botów do wykonania komendy');
    return;
  }

  if (currentCommandDelay <= 0) {
    Logger.action(\`Rozpoczynam jednoczesne wykonywanie komendy dla \${bots.length} botów (opóźnienie: 0s)\`);
    bots.forEach(bot => {
      if (!bot.manuallyDisconnected && bot.bot) {
        executeCompositeCommandForBot(bot, command);
      }
    });
    return;
  }
  
  Logger.action(\`Rozpoczynam sekwencyjne wykonywanie komendy dla \${bots.length} botów z opóźnieniem \${currentCommandDelay}s\`);
  
  for (let i = 0; i < bots.length; i++) {`;

// Normalize line endings to LF for replacement
let normalizedMain = mainContent.replace(/\r\n/g, '\n');
const normalizedOldExecuteCommand = oldExecuteCommand.replace(/\r\n/g, '\n');
const normalizedNewExecuteCommand = newExecuteCommand.replace(/\r\n/g, '\n');

if (normalizedMain.includes(normalizedOldExecuteCommand)) {
  normalizedMain = normalizedMain.replace(normalizedOldExecuteCommand, normalizedNewExecuteCommand);
  console.log('Updated executeCommandForAll');
} else {
  console.log('executeCommandForAll target not found!');
}

// Add ipcMain.on('update-command-delay')
const ipcTarget = `ipcMain.on('terminal-command', (event, data) => {`;
const ipcReplacement = `ipcMain.on('update-command-delay', (event, val) => {
  currentCommandDelay = val;
  Logger.info(\`⏱️ Zaktualizowano opóźnienie komend (live): \${currentCommandDelay}s\`);
});

ipcMain.on('terminal-command', (event, data) => {`;

const normalizedIpcTarget = ipcTarget.replace(/\r\n/g, '\n');
const normalizedIpcReplacement = ipcReplacement.replace(/\r\n/g, '\n');

if (normalizedMain.includes(normalizedIpcTarget)) {
  normalizedMain = normalizedMain.replace(normalizedIpcTarget, normalizedIpcReplacement);
  console.log('Added update-command-delay IPC handler');
} else {
  console.log('ipcMain target not found!');
}

fs.writeFileSync('src/main.js', normalizedMain.replace(/\n/g, '\r\n'), 'utf8');

// 2. Update src/index.html to add live update-command-delay event listener
let htmlContent = fs.readFileSync('src/index.html', 'utf8');

// Find a good place to add input listener, e.g. after DOMContentLoaded or next to other config handlers
const htmlTarget = `        // Save profile
        window.saveCurrentProfile = function() {`;

const htmlReplacement = `        // Live update for command delay
        const cmdDelayInput = document.getElementById('command-delay');
        if (cmdDelayInput) {
            cmdDelayInput.addEventListener('input', (e) => {
                const val = parseInt(e.target.value) || 0;
                ipcRenderer.send('update-command-delay', val);
            });
        }

        // Save profile
        window.saveCurrentProfile = function() {`;

let normalizedHtml = htmlContent.replace(/\r\n/g, '\n');
const normalizedHtmlTarget = htmlTarget.replace(/\r\n/g, '\n');
const normalizedHtmlReplacement = htmlReplacement.replace(/\r\n/g, '\n');

if (normalizedHtml.includes(normalizedHtmlTarget)) {
  normalizedHtml = normalizedHtml.replace(normalizedHtmlTarget, normalizedHtmlReplacement);
  console.log('Successfully added command-delay listener to index.html');
} else {
  console.log('htmlTarget not found!');
}

fs.writeFileSync('src/index.html', normalizedHtml.replace(/\n/g, '\r\n'), 'utf8');
console.log('Finished implementing live delay feature!');
