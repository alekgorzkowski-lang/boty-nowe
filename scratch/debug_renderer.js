const http = require('http');

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

async function main() {
  try {
    const targets = await fetchJson('http://127.0.0.1:9222/json');
    console.log('Targets:', targets);
    
    const pageTarget = targets.find(t => t.type === 'page' || t.url.includes('index.html'));
    if (!pageTarget) {
      console.log('No index.html target found');
      return;
    }
    
    const wsUrl = pageTarget.webSocketDebuggerUrl;
    console.log('Connecting to debugger:', wsUrl);
    
    const { WebSocket } = require('ws') || global;
    if (!WebSocket) {
      console.log('No global WebSocket or ws package');
      return;
    }
  } catch (e) {
    console.error(e);
  }
}
main();
