const key = "Boty-SZCZUR=1$3a7-2b-9X052-z-#4!99";
const licenseRegex = /^Boty-SZCZUR=\d[^a-zA-Z0-9\s]\d[a-z]\d-\d[a-z]-\d[A-Z]\d{3}-[a-z]-[^a-zA-Z0-9\s]\d[^a-zA-Z0-9\s]\d+$/;
console.log("MATCH:", licenseRegex.test(key));
