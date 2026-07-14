const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

// 1. Update ConfigManager to use 'C:\\Users\\szczur\\configs'
const oldConfigManagerConstructor = `  constructor() {
    let baseDir;
    if (app.isPackaged) {
      baseDir = path.dirname(process.execPath);
    } else {
      baseDir = process.cwd();
    }
    this.configsDir = path.join(baseDir, 'configs');
    this.settingsPath = path.join(this.configsDir, 'settings.json');
    this.config = null;
  }`;

const newConfigManagerConstructor = `  constructor() {
    this.configsDir = 'C:\\\\Users\\\\szczur\\\\configs';
    this.settingsPath = path.join(this.configsDir, 'settings.json');
    this.config = null;
  }`;

if (content.includes(oldConfigManagerConstructor)) {
  content = content.replace(oldConfigManagerConstructor, newConfigManagerConstructor);
  console.log('Updated ConfigManager constructor');
} else {
  console.log('Old ConfigManager constructor not found, doing substring search...');
  // Find "class ConfigManager {"
  const cmIdx = content.indexOf('class ConfigManager {');
  if (cmIdx !== -1) {
    const constrIdx = content.indexOf('constructor()', cmIdx);
    const constrEndIdx = content.indexOf('}', constrIdx);
    if (constrIdx !== -1 && constrEndIdx !== -1) {
      const oldConstr = content.substring(constrIdx, constrEndIdx + 1);
      content = content.replace(oldConstr, `constructor() {\n    this.configsDir = 'C:\\\\Users\\\\szczur\\\\configs';\n    this.settingsPath = path.join(this.configsDir, 'settings.json');\n    this.config = null;\n  }`);
      console.log('Updated ConfigManager constructor via substring search');
    }
  }
}

// 2. Add AutoTool inside createBotInstance after pathfinder plugin loads
const oldPluginLoad = `    try {
      this.bot.loadPlugin(pathfinder);
    } catch (error) {
      
    }`;

const newPluginLoad = `    try {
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

if (content.includes(oldPluginLoad)) {
  content = content.replace(oldPluginLoad, newPluginLoad);
  console.log('Added AutoTool to createBotInstance');
} else {
  console.log('oldPluginLoad not found!');
}

// 3. Update entityMoved inside setupExternalLeaderTracking to mimic head rotation (look direction)
const oldLeaderTracking = `    this.bot.on('entityMoved', (entity) => {
      if (typeof globalLeaderUsername === 'string' && entity.username === globalLeaderUsername) {
        const pos = entity.position;
        
        let shouldLog = false;
        if (!lastLoggedPos) {
          shouldLog = true;
        } else {
          const dist = Math.sqrt(
            Math.pow(pos.x - lastLoggedPos.x, 2) +
            Math.pow(pos.y - lastLoggedPos.y, 2) +
            Math.pow(pos.z - lastLoggedPos.z, 2)
          );
          if (dist >= 0.5) {
            shouldLog = true;
          }
        }
        
        if (shouldLog) {
          lastLoggedPos = { x: pos.x, y: pos.y, z: pos.z };
          this.log(\`🚶 Lider \${entity.username} zmienił pozycję na: X: \${pos.x.toFixed(1)}, Y: \${pos.y.toFixed(1)}, Z: \${pos.z.toFixed(1)}\`, ANSI.LIGHTCYAN);
        }
        
        if (this.bot.pathfinder && this.canMove()) {
          try {
            const { goals } = require('mineflayer-pathfinder');
            this.bot.pathfinder.setGoal(new goals.GoalBlock(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)));
          } catch (err) {}
        }
      }
    });`;

const newLeaderTracking = `    this.bot.on('entityMoved', (entity) => {
      if (typeof globalLeaderUsername === 'string' && entity.username === globalLeaderUsername) {
        const pos = entity.position;
        
        // Naśladowanie ruchu głową (head rotation)
        if (entity.yaw !== undefined && entity.pitch !== undefined) {
          try {
            this.bot.look(entity.yaw, entity.pitch, true);
          } catch (err) {}
        }

        let shouldLog = false;
        if (!lastLoggedPos) {
          shouldLog = true;
        } else {
          const dist = Math.sqrt(
            Math.pow(pos.x - lastLoggedPos.x, 2) +
            Math.pow(pos.y - lastLoggedPos.y, 2) +
            Math.pow(pos.z - lastLoggedPos.z, 2)
          );
          if (dist >= 0.5) {
            shouldLog = true;
          }
        }
        
        if (shouldLog) {
          lastLoggedPos = { x: pos.x, y: pos.y, z: pos.z };
          this.log(\`🚶 Lider \${entity.username} zmienił pozycję na: X: \${pos.x.toFixed(1)}, Y: \${pos.y.toFixed(1)}, Z: \${pos.z.toFixed(1)}\`, ANSI.LIGHTCYAN);
        }
        
        if (this.bot.pathfinder && this.canMove()) {
          try {
            const { goals } = require('mineflayer-pathfinder');
            this.bot.pathfinder.setGoal(new goals.GoalBlock(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)));
          } catch (err) {}
        }
      }
    });`;

if (content.includes(oldLeaderTracking)) {
  content = content.replace(oldLeaderTracking, newLeaderTracking);
  console.log('Added look imitation to setupExternalLeaderTracking');
} else {
  // LF variant
  const oldLeaderTrackingLF = oldLeaderTracking.replace(/\r/g, '');
  const newLeaderTrackingLF = newLeaderTracking.replace(/\r/g, '');
  if (content.includes(oldLeaderTrackingLF)) {
    content = content.replace(oldLeaderTrackingLF, newLeaderTrackingLF);
    console.log('Added look imitation to setupExternalLeaderTracking (LF)');
  } else {
    console.log('oldLeaderTracking not found!');
  }
}

// 4. Add /linia command support to processTerminalCommand
const oldTerminalStop = `  // Stop movement
  if (trimmedLower === '/stop') {`;

const newTerminalCommands = `  if (trimmedLower.startsWith('/linia')) {
    const parts = trimmed.split(/\\s+/);
    const action = parts[1] ? parts[1].toLowerCase() : 'pod'; // default 'pod'
    bot.executeLineFormation(action);
    return true;
  }

  // Stop movement
  if (trimmedLower === '/stop') {`;

if (content.includes(oldTerminalStop)) {
  content = content.replace(oldTerminalStop, newTerminalCommands);
  console.log('Added /linia to processTerminalCommand');
} else {
  const oldTerminalStopLF = oldTerminalStop.replace(/\r/g, '');
  const newTerminalCommandsLF = newTerminalCommands.replace(/\r/g, '');
  if (content.includes(oldTerminalStopLF)) {
    content = content.replace(oldTerminalStopLF, newTerminalCommandsLF);
    console.log('Added /linia to processTerminalCommand (LF)');
  } else {
    console.log('oldTerminalStop not found!');
  }
}

// 5. Add executeLineFormation method to BotManager class
// We can insert it right before: async gotoCoords
const oldGotoCoords = `  async gotoCoords(x, y, z, timeoutMs = 60000) {`;

const newMethod = `  async executeLineFormation(action) {
    if (!this.bot) return;

    this.log(\`📏 Rozpoczynam ustawianie w linii (tryb: \${action})...\`, ANSI.LIGHTCYAN, true);

    const activeBots = Array.from(botInstances.values())
      .filter(b => b.bot && (b.state === 'READY' || b.state === 'SPAWNED' || b.state === 'IDLE' || b.state === 'MOVING'))
      .sort((a, b) => a.username.localeCompare(b.username));

    const myIndex = activeBots.findIndex(b => b.username === this.username);
    if (myIndex === -1) return;

    let centerPos = null;
    let yaw = 0;
    if (typeof globalLeaderUsername === 'string') {
      for (const b of activeBots) {
        const leaderEntity = b.bot.nearestEntity(e => e.username === globalLeaderUsername);
        if (leaderEntity) {
          centerPos = leaderEntity.position.clone();
          yaw = leaderEntity.yaw;
          break;
        }
      }
    }

    if (!centerPos) {
      centerPos = activeBots[0].bot.entity.position.clone();
      yaw = activeBots[0].bot.entity.yaw;
    }

    const spacing = 1.5;
    const isXAligned = Math.abs(Math.cos(yaw)) > Math.abs(Math.sin(yaw));
    
    let targetX = centerPos.x;
    let targetZ = centerPos.z;

    const offset = (myIndex - (activeBots.length - 1) / 2) * spacing;
    if (isXAligned) {
      targetX += offset;
    } else {
      targetZ += offset;
    }
    const targetY = centerPos.y;

    this.log(\`📍 Moje miejsce w linii: X=\${targetX.toFixed(1)} Y=\${targetY.toFixed(1)} Z=\${targetZ.toFixed(1)}\`, ANSI.LIGHTCYAN, true);

    if (this.bot.pathfinder) {
      try {
        const { Movements } = require('mineflayer-pathfinder');
        const mcData = require('minecraft-data')(this.bot.version);
        const movements = new Movements(this.bot, mcData);
        movements.canDig = false;
        movements.allowSprinting = true;
        movements.canSprint = true;
        this.bot.pathfinder.setMovements(movements);
      } catch (err) {}
    }

    const { goals } = require('mineflayer-pathfinder');
    const goal = new goals.GoalBlock(Math.floor(targetX), Math.floor(targetY), Math.floor(targetZ));
    
    this.state = 'MOVING';
    try {
      await this.bot.pathfinder.goto(goal);
      this.state = 'IDLE';
      this.log(\`✅ Ustawiony w linii! Rozpoczynam kopanie...\`, ANSI.LIGHTGREEN, true);
      
      try {
        await this.bot.look(yaw, 0, true);
      } catch (e) {}

      await new Promise(r => setTimeout(r, myIndex * 150));

      let blockPos;
      if (action === 'przed') {
        const dx = Math.round(-Math.sin(this.bot.entity.yaw));
        const dz = Math.round(-Math.cos(this.bot.entity.yaw));
        blockPos = this.bot.entity.position.offset(dx, 0, dz).floor();
      } else {
        blockPos = this.bot.entity.position.offset(0, -1, 0).floor();
      }

      const block = this.bot.blockAt(blockPos);
      if (block && block.name !== 'air') {
        this.log(\`⛏️ Kopie blok: \${block.displayName || block.name} na pozycji X:\${blockPos.x} Y:\${blockPos.y} Z:\${blockPos.z}\`, ANSI.LIGHTGREEN, true);
        try {
          await this.bot.lookAt(block.position.offset(0.5, 0.5, 0.5));
          await this.bot.dig(block);
          this.log(\`✅ Wykopano blok!\`, ANSI.LIGHTGREEN, true);
        } catch (err) {
          this.log(\`❌ Błąd kopania: \${err.message}\`, ANSI.RED, true);
        }
      } else {
        this.log(\`⚠️ Brak bloku do wykopania na pozycji X:\${blockPos.x} Y:\${blockPos.y} Z:\${blockPos.z}\`, ANSI.YELLOW, true);
      }
    } catch (err) {
      this.state = 'IDLE';
      this.log(\`❌ Nie udało się ustawić w linii: \${err.message}\`, ANSI.RED, true);
    }
  }

  async gotoCoords(x, y, z, timeoutMs = 60000) {`;

if (content.includes(oldGotoCoords)) {
  content = content.replace(oldGotoCoords, newMethod);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('SUCCESSFULLY APPLIED ALL FEATURES');
} else {
  console.log('oldGotoCoords not found!');
}
