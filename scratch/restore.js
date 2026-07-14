const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '../src/main.js');
let content = fs.readFileSync(file, 'utf8');

// 1. Update start-bots to support commandDelay
content = content.replace(
  /const\s*\{\s*accounts,\s*serverConfig,\s*delay,\s*webhookConfig\s*\}\s*=\s*data;/,
  'const { accounts, serverConfig, delay, commandDelay, webhookConfig } = data;\r\n  if (commandDelay !== undefined) {\r\n    currentCommandDelay = commandDelay;\r\n  }'
);

content = content.replace(
  /const\s*configToSave\s*=\s*\{\r?\n\s*licenseKey:\s*licenseManager\.licenseKey,\r?\n\s*accounts:\s*accounts,\r?\n\s*serverConfig:\s*serverConfig,\r?\n\s*joinDelay:\s*delay,\r?\n\s*webhookConfig:\s*webhookConfig,/g,
  'const configToSave = {\r\n    licenseKey: licenseManager.licenseKey,\r\n    accounts: accounts,\r\n    serverConfig: serverConfig,\r\n    joinDelay: delay,\r\n    commandDelay: commandDelay,\r\n    webhookConfig: webhookConfig,'
);

// 2. Append electron lifecycle and viewer methods
const codeToAppend = `

function createViewerWindow(username, port) {
  if (viewerWindows.has(username)) {
    const existingWindow = viewerWindows.get(username);
    if (existingWindow && !existingWindow.isDestroyed()) {
      existingWindow.focus();
      return;
    }
  }

  const viewerWindow = new BrowserWindow({
    width: 1100,
    height: 800,
    backgroundColor: '#000000',
    title: \`🔥 Prismarine Viewer - \${username}\`,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  const viewerUrl = \`http://localhost:\${port}\`;
  viewerWindow.loadURL(viewerUrl);

  viewerWindow.on('closed', () => {
    viewerWindows.delete(username);
    Logger.info(\`Viewer zamknięty: \${username}\`);
  });

  viewerWindows.set(username, viewerWindow);
  Logger.info(\`Viewer otworzony dla \${username} (port \${port})\`);
}

function createBotDetailWindow(username) {
  if (botDetailWindows.has(username)) {
    const existingWindow = botDetailWindows.get(username);
    if (existingWindow && !existingWindow.isDestroyed()) {
      existingWindow.focus();
      return;
    }
  }

  const bot = botInstances.get(username);
  const botStats = bot ? bot.getStats() : null;

  const detailWindow = new BrowserWindow({
    width: 900,
    height: 700,
    backgroundColor: '#0a0e27',
    title: \`📊 Bot Details - \${username}\`,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  const htmlContent = \`<!DOCTYPE html><html lang="pl"><head><meta charset="UTF-8"><title>Bot Details</title></head><body><h1>\${username}</h1><p>Details window placeholder</p></body></html>\`;

  detailWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent));

  detailWindow.on('closed', () => {
    botDetailWindows.delete(username);
    Logger.info(\`Bot detail window zamknięte: \${username}\`);
  });

  botDetailWindows.set(username, detailWindow);
  Logger.info(\`Bot detail window otwarte dla \${username}\`);
}

app.whenReady().then(() => {
  createWindow();
  
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  licenseManager.stopPeriodicVerification();
  
  botInstances.forEach(bot => {
    bot.disconnect();
  });
  botInstances.clear();
  
  viewerWindows.forEach(window => {
    if (!window.isDestroyed()) {
      window.close();
    }
  });
  viewerWindows.clear();
  
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  licenseManager.stopPeriodicVerification();
  
  botInstances.forEach(bot => {
    bot.disconnect();
  });
  
  viewerWindows.forEach(window => {
    if (!window.isDestroyed()) {
      window.close();
    }
  });
  
  Logger.info('Aplikacja zamknięta');
});
`;

fs.writeFileSync(file, content.trim() + codeToAppend, 'utf8');
console.log('Successfully updated main.js');
