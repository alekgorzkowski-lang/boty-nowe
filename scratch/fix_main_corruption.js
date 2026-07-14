const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

const target = `    if (this.chatLockActive || this.preClickFreeze || this.transitionState) {\r
      this.log(\`🚫 Klik zablokowany (freeze aktywny)\`, ANSI.YELLOW, true);\r
    \r
    if (this.playerRadarInterval) {`;

const replacement = `    if (this.chatLockActive || this.preClickFreeze || this.transitionState) {\r
      this.log(\`🚫 Klik zablokowany (freeze aktywny)\`, ANSI.YELLOW, true);\r
      return false;\r
    }\r
\r
    const slotNum = parseInt(slot);\r
    if (isNaN(slotNum)) {\r
      this.log(\`❌ Nieprawidłowy slot: \${slot} (musi być liczbą)\`, ANSI.RED, true);\r
      return false;\r
    }\r
\r
    if (slotNum < 0 || slotNum >= this.currentWindow.slots.length) {\r
      this.log(\`❌ Slot \${slotNum} poza zakresem (0-\${this.currentWindow.slots.length - 1})\`, ANSI.RED, true);\r
      return false;\r
    }\r
\r
    const item = this.currentWindow.slots[slotNum];\r
    const itemName = item ? (item.displayName || item.name || 'UNKNOWN') : 'AIR';\r
    \r
    this.log(\`🖱️ Klikam slot \${slotNum}: \${itemName}\`, ANSI.LIGHTCYAN, true);\r
    Logger.action(\`\${this.username} GUI CLICK: slot \${slotNum} - \${itemName}\`);\r
\r
    try {\r
      this.bot.clickWindow(slotNum, 0, 0);\r
      this.log(\`✅ Kliknięto slot \${slotNum} w GUI\`, ANSI.LIGHTGREEN, true);\r
      return true;\r
    } catch (error) {\r
      this.log(\`❌ Błąd kliknięcia GUI: \${error.message}\`, ANSI.RED, true);\r
      Logger.error(\`GUI click failed for \${this.username}: \${error.message}\`);\r
      return false;\r
    }\r
  }\r
\r
  disconnect() {\r
    this.currentWindow = null;\r
    this.manuallyDisconnected = true;\r
    \r
    this.logBox(\`🔴 MANUALNE ROZŁĄCZENIE\`, ANSI.RED);\r
    \r
    this.clearAllTimers();\r
    this.closeViewer();\r
    \r
    if (this.playerRadarInterval) {`;

if (content.includes(target)) {
  content = content.replace(target, replacement);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('SUCCESSFULLY FIXED MAIN CORRUPTION');
} else {
  console.log('Target content not found!');
}
