const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

// 1. Add look mirroring to setupExternalLeaderTracking
const targetLook = `this.bot.on('entityMoved', (entity) => {
      if (typeof globalLeaderUsername === 'string' && entity.username === globalLeaderUsername) {
        const pos = entity.position;`;

const replacementLook = `this.bot.on('entityMoved', (entity) => {
      if (typeof globalLeaderUsername === 'string' && entity.username === globalLeaderUsername) {
        if (entity.yaw !== undefined && entity.pitch !== undefined) {
          try {
            this.bot.look(entity.yaw, entity.pitch, true);
          } catch (err) {}
        }
        const pos = entity.position;`;

// Normalize line endings to LF to perform easy replacement
const normalized = content.replace(/\r\n/g, '\n');
const normalizedTargetLook = targetLook.replace(/\r\n/g, '\n');
const normalizedReplacementLook = replacementLook.replace(/\r\n/g, '\n');

if (normalized.includes(normalizedTargetLook)) {
  let updated = normalized.replace(normalizedTargetLook, normalizedReplacementLook);
  
  // 2. Add AutoTool inside createBotInstance after pathfinder plugin loads
  const targetAutotool = `    try {
      this.bot.loadPlugin(pathfinder);
    } catch (error) {
      
    }`;
  const replacementAutotool = `    try {
      this.bot.loadPlugin(pathfinder);
    } catch (error) {}

    // Hook dig function for global AutoTool functionality
    try {
      const originalDig = this.bot.dig;
      this.bot.dig = async (block, forceLook, digSide) => {
        try {
          const tool = this.bot.pathfinder?.bestHarvestTool(block) || 
                       this.bot.inventory.items().find(i => i.name.includes('pickaxe') || i.name.includes('shovel') || i.name.includes('axe') || i.name.includes('sword'));
          if (tool) {
            await this.bot.equip(tool, 'hand');
          }
        } catch (err) {}
        return originalDig.call(this.bot, block, forceLook, digSide);
      };
    } catch (err) {}`;

  const normalizedTargetAutotool = targetAutotool.replace(/\r\n/g, '\n');
  const normalizedReplacementAutotool = replacementAutotool.replace(/\r\n/g, '\n');

  if (updated.includes(normalizedTargetAutotool)) {
    updated = updated.replace(normalizedTargetAutotool, normalizedReplacementAutotool);
    console.log('Successfully added look and autotool hooks!');
  } else {
    console.log('Target autotool not found!');
  }

  // 3. Add /linia to processTerminalCommand
  const targetLinia = `  // Stop movement
  if (trimmedLower === '/stop') {`;
  const replacementLinia = `  if (trimmedLower.startsWith('/linia')) {
    const parts = trimmed.split(/\\s+/);
    const action = parts[1] ? parts[1].toLowerCase() : 'pod'; // default 'pod'
    bot.executeLineFormation(action);
    return true;
  }

  // Stop movement
  if (trimmedLower === '/stop') {`;

  const normalizedTargetLinia = targetLinia.replace(/\r\n/g, '\n');
  const normalizedReplacementLinia = replacementLinia.replace(/\r\n/g, '\n');

  if (updated.includes(normalizedTargetLinia)) {
    updated = updated.replace(normalizedTargetLinia, normalizedReplacementLinia);
    console.log('Successfully added /linia command handler!');
  } else {
    console.log('Target linia not found!');
  }

  // Write back to main.js using CRLF line endings
  fs.writeFileSync('src/main.js', updated.replace(/\n/g, '\r\n'), 'utf8');
  console.log('Done!');
} else {
  console.log('Target look not found!');
}
