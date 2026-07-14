const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

const target = `      } catch (e) {
        const oldPath = path.join(process.cwd(), 'zapisane_konta.json');
        try {
          const oldData = await fs.readFile(oldPath, 'utf8');
          const oldConfig = JSON.parse(oldData);
          settings.licenseKey = oldConfig.licenseKey || null;
          settings.activeProfile = oldConfig.activeProfile || 'default';
          
          if (oldConfig.profiles) {
            for (const [name, prof] of Object.entries(oldConfig.profiles)) {
              await fs.writeFile(path.join(this.configsDir, \`\${name}.json\`), JSON.stringify(prof, null, 2), 'utf8');
            }
          } else {
            const defaultProfile = {
              accounts: oldConfig.accounts || [],
              serverConfig: oldConfig.serverConfig || {},
              joinDelay: oldConfig.joinDelay || 5,
              commandDelay: oldConfig.commandDelay || 10,
              webhookConfig: oldConfig.webhookConfig || {}
            };
            await fs.writeFile(path.join(this.configsDir, 'default.json'), JSON.stringify(defaultProfile, null, 2), 'utf8');
          }
          await fs.writeFile(this.settingsPath, JSON.stringify(settings, null, 2), 'utf8');
        } catch (oldErr) {}
      }`;

const replacement = `      } catch (e) {
        const possibleOldPaths = [
          path.join(process.cwd(), 'zapisane_konta.json'),
          path.join(this.configsDir, '..', 'zapisane_konta.json'),
          path.join(this.configsDir, '..', '..', 'zapisane_konta.json'),
          path.join(path.dirname(process.execPath), 'zapisane_konta.json'),
          path.join(path.dirname(process.execPath), '..', '..', 'zapisane_konta.json')
        ];
        
        let oldConfig = null;
        for (const oldPath of possibleOldPaths) {
          try {
            const oldData = await fs.readFile(oldPath, 'utf8');
            oldConfig = JSON.parse(oldData);
            Logger.success(\`📂 Zaimportowano konfigurację z: \${oldPath}\`);
            break;
          } catch (err) {}
        }

        if (oldConfig) {
          settings.licenseKey = oldConfig.licenseKey || null;
          settings.activeProfile = oldConfig.activeProfile || 'default';
          
          if (oldConfig.profiles) {
            for (const [name, prof] of Object.entries(oldConfig.profiles)) {
              await fs.writeFile(path.join(this.configsDir, \`\${name}.json\`), JSON.stringify(prof, null, 2), 'utf8');
            }
          } else {
            const defaultProfile = {
              accounts: oldConfig.accounts || [],
              serverConfig: oldConfig.serverConfig || {},
              joinDelay: oldConfig.joinDelay || 5,
              commandDelay: oldConfig.commandDelay || 10,
              webhookConfig: oldConfig.webhookConfig || {}
            };
            await fs.writeFile(path.join(this.configsDir, 'default.json'), JSON.stringify(defaultProfile, null, 2), 'utf8');
          }
          await fs.writeFile(this.settingsPath, JSON.stringify(settings, null, 2), 'utf8');
        }
      }`;

if (content.includes(target)) {
  content = content.replace(target, replacement);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('SUCCESSFULLY UPDATED MIGRATION PATHS');
} else {
  // Try LF variant
  const targetLF = target.replace(/\r/g, '');
  const replacementLF = replacement.replace(/\r/g, '');
  if (content.includes(targetLF)) {
    content = content.replace(targetLF, replacementLF);
    fs.writeFileSync('src/main.js', content, 'utf8');
    console.log('SUCCESSFULLY UPDATED MIGRATION PATHS (LF)');
  } else {
    console.log('Migration block not found!');
  }
}
