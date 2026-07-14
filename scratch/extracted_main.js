Created At: 2026-07-13T21:38:45Z
Completed At: 2026-07-13T21:38:45Z
File Path: `file:///c:/Users/szczur/Desktop/Cheaty%20SRC/Boty%20AnA/scratch/restore.js`
Total Lines: 138
Total Bytes: 3979
Showing lines 1 to 138
The following code has been modified to include a line number before every line, in the format: <line_number>: <original_line>. Please note that any changes targeting the original code should remove the line number, colon, and leading space.
1: const fs = require('fs');
2: const path = require('path');
3: 
4: const file = path.join(__dirname, '../src/main.js');
5: let content = fs.readFileSync(file, 'utf8');
6: 
7: // 1. Update start-bots to support commandDelay
8: content = content.replace(
9:   /const\s*\{\s*accounts,\s*serverConfig,\s*delay,\s*webhookConfig\s*\}\s*=\s*data;/,
10:   'const { accounts, serverConfig, delay, commandDelay, webhookConfig } = data;\r\n  if (commandDelay !== undefined) {\r\n    currentCommandDelay = commandDelay;\r\n  }'
11: );
12: 
13: content = content.replace(
14:   /const\s*configToSave\s*=\s*\{\r?\n\s*licenseKey:\s*licenseManager\.licenseKey,\r?\n\s*accounts:\s*accounts,\r?\n\s*serverConfig:\s*serverConfig,\r?\n\s*joinDelay:\s*delay,\r?\n\s*webhookConfig:\s*webhookConfig,/g,
15:   'const configToSave = {\r\n    licenseKey: licenseManager.licenseKey,\r\n    accounts: accounts,\r\n    serverConfig: serverConfig,\r\n    joinDelay: delay,\r\n    commandDelay: commandDelay,\r\n    webhookConfig: webhookConfig,'
16: );
17: 
18: // 2. Append electron lifecycle and viewer methods
19: const codeToAppend = `
20: 
21: function createViewerWindow(username, port) {
22:   if (viewerWindows.has(username)) {
23:     const existingWindow = viewerWindows.get(username);
24:     if (existingWindow && !existingWindow.isDestroyed()) {
25:       existingWindow.focus();
26:       return;
27:     }
28:   }
29: 
30:   const viewerWindow = new BrowserWindow({
31:     width: 1100,
32:     height: 800,
33:     backgroundColor: '#000000',
34:     title: \`🔥 Prismarine Viewer - \${username}\`,
35:     webPreferences: {
36:       nodeIntegration: false,
37:       contextIsolation: true
38:     }
39:   });
40: 
41:   const viewerUrl = \`http://localhost:\${port}\`;
42:   viewerWindow.loadURL(viewerUrl);
43: 
44:   viewerWindow.on('closed', () => {
45:     viewerWindows.delete(username);
46:     Logger.info(\`Viewer zamknięty: \${username}\`);
47:   });
48: 
49:   viewerWindows.set(username, viewerWindow);
50:   Logger.info(\`Viewer otworzony dla \${username} (port \${port})\`);
51: }
52: 
53: function createBotDetailWindow(username) {
54:   if (botDetailWindows.has(username)) {
55:     const existingWindow = botDetailWindows.get(username);
56:     if (existingWindow && !existingWindow.isDestroyed()) {
57:       existingWindow.focus();
58:       return;
59:     }
60:   }
61: 
62:   const bot = botInstances.get(username);
63:   const botStats = bot ? bot.getStats() : null;
64: 
65:   const detailWindow = new BrowserWindow({
66:     width: 900,
67:     height: 700,
68:     backgroundColor: '#0a0e27',
69:     title: \`📊 Bot Details - \${username}\`,
70:     webPreferences: {
71:       nodeIntegration: true,
72:       contextIsolation: false
73:     }
74:   });
75: 
76:   const htmlContent = \`<!DOCTYPE html><html lang="pl"><head><meta charset="UTF-8"><title>Bot Details</title></head><body><h1>\${username}</h1><p>Details window placeholder</p></body></html>\`;
77: 
78:   detailWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent));
79: 
80:   detailWindow.on('closed', () => {
81:     botDetailWindows.delete(username);
82:     Logger.info(\`Bot detail window zamknięte: \${username}\`);
83:   });
84: 
85:   botDetailWindows.set(username, detailWindow);
86:   Logger.info(\`Bot detail window otwarte dla \${username}\`);
87: }
88: 
89: app.whenReady().then(() => {
90:   createWindow();
91:   
92:   app.on('activate', () => {
93:     if (BrowserWindow.getAllWindows().length === 0) {
94:       createWindow();
95:     }
96:   });
97: });
98: 
99: app.on('window-all-closed', () => {
100:   licenseManager.stopPeriodicVerification();
101:   
102:   botInstances.forEach(bot => {
103:     bot.disconnect();
104:   });
105:   botInstances.clear();
106:   
107:   viewerWindows.forEach(window => {
108:     if (!window.isDestroyed()) {
109:       window.close();
110:     }
111:   });
112:   viewerWindows.clear();
113:   
114:   if (process.platform !== 'darwin') {
115:     app.quit();
116:   }
117: });
118: 
119: app.on('before-quit', () => {
120:   licenseManager.stopPeriodicVerification();
121:   
122:   botInstances.forEach(bot => {
123:     bot.disconnect();
124:   });
125:   
126:   viewerWindows.forEach(window => {
127:     if (!window.isDestroyed()) {
128:       window.close();
129:     }
130:   });
131:   
132:   Logger.info('Aplikacja zamknięta');
133: });
134: `;
135: 
136: fs.writeFileSync(file, content.trim() + codeToAppend, 'utf8');
137: console.log('Successfully updated main.js');
138: 
The above content shows the entire, complete file contents of the requested file.
