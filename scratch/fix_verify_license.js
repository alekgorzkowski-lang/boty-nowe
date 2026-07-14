const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

const startStr = "  async verifyLicense(key, retryCount = 0) {\r\n    this.isValid = true;\r\n    this.licenseKey = \"BYPASS\";\r\n    return { valid: true, data: { user: \"Tadeusz\", expires_at: \"Nigdy\" } };\r\n  };";
const endStr = "    return { valid: true, data: fakeResponseData };\r\n  }";

const startIdx = content.indexOf(startStr);
const endIdx = content.indexOf(endStr);

if (startIdx !== -1 && endIdx !== -1) {
  const replacement = `  async verifyLicense(key, retryCount = 0) {\r
    this.isValid = true;\r
    this.licenseKey = "BYPASS";\r
    return { valid: true, data: { user: "Tadeusz", expires_at: "Nigdy" } };\r
  }`;
  
  content = content.substring(0, startIdx) + replacement + content.substring(endIdx + endStr.length);
  fs.writeFileSync('src/main.js', content, 'utf8');
  console.log('Successfully fixed verifyLicense function');
} else {
  console.log('verifyLicense signature not found!');
}
