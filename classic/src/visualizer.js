class Visualizer {
    static drawNetwork(ctx, network) {
        const margin = 50;
        const left   = margin;
        const top    = margin;
        const width  = ctx.canvas.width  - margin * 2;
        const height = ctx.canvas.height - margin * 2;

        // Background fill
        ctx.fillStyle = "#07070f";
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

        const levelHeight = height / network.level.length;

        for (let i = network.level.length - 1; i >= 0; i--) {
            const levelTop = top + lerp(
                height - levelHeight,
                0,
                network.level.length === 1 ? 0.5 : i / (network.level.length - 1)
            );
            ctx.setLineDash([7, 3]);
            Visualizer.drawLevel(
                ctx, network.level[i],
                left, levelTop, width, levelHeight,
                i === network.level.length - 1 ? ['↑', '←', '→', '↓'] : []
            );
        }
    }

    static drawLevel(ctx, level, left, top, width, height, outputLabels) {
        const right  = left + width;
        const bottom = top  + height;
        const { inputs, outputs, weights, biases } = level;

        // ── Draw connections ─────────────────────────────────────────────────
        for (let i = 0; i < inputs.length; i++) {
            for (let j = 0; j < outputs.length; j++) {
                ctx.beginPath();
                ctx.moveTo(Visualizer.#nodeX(inputs,  i, left, right), bottom);
                ctx.lineTo(Visualizer.#nodeX(outputs, j, left, right), top);
                ctx.lineWidth   = 2;
                ctx.strokeStyle = getRGBA(weights[i][j]);
                ctx.stroke();
            }
        }

        const nodeR = 18;

        // ── Input nodes ──────────────────────────────────────────────────────
        for (let i = 0; i < inputs.length; i++) {
            const x = Visualizer.#nodeX(inputs, i, left, right);
            ctx.beginPath(); ctx.arc(x, bottom, nodeR,       0, Math.PI * 2);
            ctx.fillStyle = "#0d0d1e"; ctx.fill();
            ctx.beginPath(); ctx.arc(x, bottom, nodeR * 0.6, 0, Math.PI * 2);
            ctx.fillStyle = getRGBA(inputs[i]); ctx.fill();
        }

        // ── Output nodes ─────────────────────────────────────────────────────
        for (let i = 0; i < outputs.length; i++) {
            const x = Visualizer.#nodeX(outputs, i, left, right);

            // Outer ring
            ctx.beginPath(); ctx.arc(x, top, nodeR, 0, Math.PI * 2);
            ctx.fillStyle = "#0d0d1e"; ctx.fill();

            // Fill by activation
            ctx.beginPath(); ctx.arc(x, top, nodeR * 0.6, 0, Math.PI * 2);
            ctx.fillStyle = getRGBA(outputs[i]); ctx.fill();

            // Bias ring
            ctx.beginPath();
            ctx.arc(x, top, nodeR * 0.8, 0, Math.PI * 2);
            ctx.strokeStyle = getRGBA(biases[i]);
            ctx.lineWidth   = 2;
            ctx.setLineDash([3, 3]);
            ctx.stroke();
            ctx.setLineDash([]);

            // Arrow label
            if (outputLabels[i]) {
                ctx.textAlign    = "center";
                ctx.textBaseline = "middle";
                ctx.fillStyle    = "#000";
                ctx.font         = nodeR * 1.3 + "px Arial";
                ctx.fillText(outputLabels[i], x, top + 1);
                ctx.lineWidth    = 0.5;
                ctx.strokeStyle  = "#fff";
                ctx.strokeText(outputLabels[i], x, top + 1);
            }
        }
    }

    static #nodeX(nodes, index, left, right) {
        return lerp(left, right, nodes.length === 1 ? 0.5 : index / (nodes.length - 1));
    }
}