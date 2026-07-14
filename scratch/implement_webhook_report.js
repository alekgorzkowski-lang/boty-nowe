const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

const target = `function setupWebhookReporter(webhookConfig) {`;

const newFunction = `async function sendWebhookReport(webhookConfig) {\r
  if (!webhookConfig || !webhookConfig.url || webhookConfig.url.trim() === '') {\r
    return;\r
  }\r
\r
  const bots = Array.from(botInstances.values());\r
  if (bots.length === 0) return;\r
\r
  const mode = webhookConfig.mode || 'grouped';\r
  \r
  const botReports = bots.map(botManager => {\r
    const username = botManager.username;\r
    const state = botManager.state;\r
    \r
    let tripleHookCount = 0;\r
    let money = 'Brak danych';\r
    \r
    if (botManager.bot) {\r
      const bot = botManager.bot;\r
      try {\r
        if (bot.inventory) {\r
          const items = bot.inventory.items();\r
          for (const item of items) {\r
            const name = (item.name || '').toLowerCase();\r
            const displayName = (item.displayName || '').toLowerCase();\r
            if (name.includes('triple_hook') || name.includes('tripwire_hook') || name.includes('triple') || \r
                displayName.includes('triple_hook') || displayName.includes('tripwire_hook') || displayName.includes('triple')) {\r
              tripleHookCount += item.count;\r
            }\r
          }\r
        }\r
      } catch (e) {}\r
\r
      try {\r
        if (bot.scoreboards) {\r
          for (const boardName of Object.keys(bot.scoreboards)) {\r
            const board = bot.scoreboards[boardName];\r
            if (board.itemsMap) {\r
              const scoreObj = board.itemsMap[bot.username];\r
              if (scoreObj && scoreObj.value !== undefined) {\r
                money = scoreObj.value;\r
                break;\r
              }\r
            }\r
          }\r
        }\r
      } catch (e) {}\r
    }\r
\r
    return {\r
      username,\r
      status: state,\r
      tripleHookCount,\r
      money\r
    };\r
  });\r
\r
  try {\r
    if (mode === 'individual') {\r
      for (const rep of botReports) {\r
        const embed = {\r
          title: \`🤖 Status bota: \${rep.username}\`,\r
          color: rep.status === 'READY' || rep.status === 'SPAWNED' ? 3066993 : 15158332,\r
          fields: [\r
            { name: 'Status', value: rep.status, inline: true },\r
            { name: 'Triple Hook w EQ', value: String(rep.tripleHookCount), inline: true },\r
            { name: 'Kasa ($) na Scoreboardzie', value: String(rep.money), inline: true }\r
          ],\r
          timestamp: new Date().toISOString()\r
        };\r
\r
        await axios.post(webhookConfig.url, { embeds: [embed] });\r
      }\r
    } else {\r
      const fields = botReports.map(rep => {\r
        return {\r
          name: \`🤖 \${rep.username}\`,\r
          value: \`**Status:** \${rep.status}\\n**Haki (triple_hook):** \${rep.tripleHookCount}\\n**Kasa ($):** \${rep.money}\`,\r
          inline: true\r
        };\r
      });\r
\r
      const chunks = [];\r
      for (let i = 0; i < fields.length; i += 25) {\r
        chunks.push(fields.slice(i, i + 25));\r
      }\r
\r
      for (let i = 0; i < chunks.length; i++) {\r
        const embed = {\r
          title: \`📋 Zbiorczy raport statusu botów (Część \${i + 1}/\${chunks.length})\`,\r
          color: 3447003,\r
          fields: chunks[i],\r
          timestamp: new Date().toISOString(),\r
          footer: { text: 'Bot Manager v3.4' }\r
        };\r
\r
        await axios.post(webhookConfig.url, { embeds: [embed] });\r
      }\r
    }\r
    Logger.success('📢 Wysłano raport Discord Webhook');\r
  } catch (error) {\r
    Logger.error(\`❌ Błąd wysyłania Discord Webhook: \${error.message}\`);\r
  }\r
}\r
\r
function setupWebhookReporter(webhookConfig) {`;

if (content.includes(target)) {
  content = content.replace(target, newFunction);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('SUCCESSFULLY IMPLEMENTED sendWebhookReport');
} else {
  console.log('Target not found!');
}
