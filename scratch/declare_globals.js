const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

// Declare them right before class ConfigManager
const target = 'class ConfigManager {';
const declaration = 'let webhookTimer = null;\r\nlet currentWebhookConfig = null;\r\n\r\nclass ConfigManager {';

if (!content.includes('let webhookTimer')) {
  content = content.replace(target, declaration);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('Successfully declared webhook globals in main.js');
} else {
  console.log('webhookTimer already declared!');
}
