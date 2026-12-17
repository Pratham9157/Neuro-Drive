// Loads the engine into Node, for the tests and the training tool.
const fs = require("fs"), path = require("path"), vm = require("vm");
const dir = path.join(__dirname, "..", "src", "core");
for (const f of ["kernel", "math", "track", "vehicle", "traffic", "neat", "pilot", "trainer", "race", "city", "outskirts", "citysim", "depot", "citylife", "drawbridge", "crew", "onfoot", "cableway", "crash", "footpath", "emergency", "casualty", "cityschool", "worker"]) {
    const p = path.join(dir, f + ".js");
    if (fs.existsSync(p)) vm.runInThisContext(fs.readFileSync(p, "utf8"), { filename: p });
}
module.exports = globalThis.NR;
