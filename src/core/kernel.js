/**
 * NeuroCitySim kernel.
 *
 * Browsers refuse `import` and `new Worker(file)` on file:// pages, but this
 * project must keep working by double-clicking index.html. So each core module
 * registers itself as a function: it runs here, and its source text is also
 * used to assemble a Blob worker. One copy of the engine serves the page, the
 * training worker and the Node tests.
 */
(function (root) {
    const modules = [];
    const NR = root.NR = {
        define(fn) { modules.push(fn); fn(NR); },
        workerSource() {
            return `"use strict";const NR={define(f){f(NR)}};\n` +
                modules.map(f => `(${f.toString()})(NR);`).join("\n") +
                `\nNR.startWorker(self);`;
        }
    };
})(globalThis);
