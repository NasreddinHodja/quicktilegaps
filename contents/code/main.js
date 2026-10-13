// SPDX-FileCopyrightText: 2026 Tomás Bizet <tbizetde@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Gaps for windows placed by KWin's quick tiling and by maximise.

const MaximizeFull = 3; // MaximizeVertical | MaximizeHorizontal

let innerGap = 8;
let outerGap = 8;
let maximizedGap = 0;
let gapFullScreen = false;
let interactive = false;

function gapSetting(key, fallback) {
    const value = parseInt(readConfig(key, fallback), 10);
    return isNaN(value) || value < 0 ? fallback : value;
}

function boolSetting(key, fallback) {
    const value = readConfig(key, fallback);
    if (typeof value === "boolean") {
        return value;
    }
    return value === "true" ? true : value === "false" ? false : fallback;
}

function loadConfig() {
    innerGap = gapSetting("InnerGap", 8);
    outerGap = gapSetting("OuterGap", 8);
    maximizedGap = gapSetting("MaximizedGap", 0);
    gapFullScreen = boolSetting("GapFullScreen", false);
}

function sameRect(a, b) {
    const tolerance = 2; // committed frames land a pixel or so off
    return Math.abs(a.x - b.x) <= tolerance
        && Math.abs(a.y - b.y) <= tolerance
        && Math.abs(a.width - b.width) <= tolerance
        && Math.abs(a.height - b.height) <= tolerance;
}

function inset(rect, left, top, right, bottom) {
    return {
        x: rect.x + left,
        y: rect.y + top,
        width: rect.width - left - right,
        height: rect.height - top - bottom
    };
}

function intersect(a, b) {
    const x = Math.max(a.x, b.x);
    const y = Math.max(a.y, b.y);
    return {
        x: x,
        y: y,
        width: Math.min(a.x + a.width, b.x + b.width) - x,
        height: Math.min(a.y + a.height, b.y + b.height) - y
    };
}

function topmost(tile) {
    let root = tile;
    while (root.parent) {
        root = root.parent;
    }
    return root;
}

function customRoot(window) {
    if (typeof workspace.rootTile === "function") { // Plasma 6.7 and later
        const desktop = window.desktops.length > 0
            ? window.desktops[0]
            : workspace.currentDesktop;
        return workspace.rootTile(window.output, desktop);
    }
    const tiling = workspace.tilingForScreen(window.output.name);
    return tiling ? tiling.rootTile : null;
}

function fullScreenArea(window) {
    return workspace.clientArea(KWin.FullScreenArea, window);
}

function applyGap(window, force) {
    if (window.fullScreen && !gapFullScreen) {
        return;
    }
    if (!window.output) {
        return;
    }

    const area = workspace.clientArea(KWin.MaximizeArea, window);
    const tile = window.tile;
    let base;
    let margins;
    let placement;

    if (window.fullScreen) {
        base = area;
        margins = [maximizedGap, maximizedGap, maximizedGap, maximizedGap];
        placement = fullScreenArea(window);
    } else if (tile) {
        const root = topmost(tile);
        if (root === customRoot(window)) {
            return; // KWin pads custom layouts itself
        }
        if (root.padding !== innerGap) {
            root.padding = innerGap;
        }

        // KWin's padding gives shared edges half the inner gap and boundary
        // edges the whole of it; only the boundary edges differ from KWin.
        const rel = tile.relativeGeometry;
        const onLeft = rel.x <= 0;
        const onTop = rel.y <= 0;
        const onRight = rel.x + rel.width >= 1;
        const onBottom = rel.y + rel.height >= 1;
        const half = innerGap / 2;
        base = intersect(tile.absoluteGeometry, window.output.geometry);
        placement = inset(base,
            onLeft ? innerGap : half,
            onTop ? innerGap : half,
            onRight ? innerGap : half,
            onBottom ? innerGap : half);
        margins = [
            onLeft ? outerGap : half,
            onTop ? outerGap : half,
            onRight ? outerGap : half,
            onBottom ? outerGap : half
        ];
    } else if (window.maximizeMode === MaximizeFull) {
        base = area;
        margins = [maximizedGap, maximizedGap, maximizedGap, maximizedGap];
        placement = base;
    } else {
        return;
    }

    const frame = inset(base, margins[0], margins[1], margins[2], margins[3]);
    if (sameRect(window.frameGeometry, frame)) {
        return;
    }
    // Anywhere else is a window moved by hand.
    if (!force && !sameRect(window.frameGeometry, placement)) {
        return;
    }
    if (frame.width > 0 && frame.height > 0) {
        window.frameGeometry = frame;
    }
}

function watch(window) {
    if (!window || !window.managed) {
        return;
    }
    const placed = function () {
        applyGap(window, true);
    };
    window.tileChanged.connect(placed);
    window.maximizedChanged.connect(placed);
    window.fullScreenChanged.connect(function () {
        if (window.fullScreen && !gapFullScreen) {
            window.frameGeometry = fullScreenArea(window);
            return;
        }
        placed();
    });
    window.frameGeometryChanged.connect(function () {
        if (!interactive) {
            applyGap(window, false);
        }
    });
    window.interactiveMoveResizeStarted.connect(function () {
        interactive = true;
    });
    window.interactiveMoveResizeFinished.connect(function () {
        interactive = false;
        workspace.windowList().forEach(function (other) {
            applyGap(other, false);
        });
    });

    applyGap(window, true);
}

function regapAll() {
    workspace.windowList().forEach(function (window) {
        applyGap(window, true);
    });
}

loadConfig();

options.configChanged.connect(function () {
    loadConfig();
    regapAll();
});

workspace.virtualScreenGeometryChanged.connect(regapAll);
workspace.screensChanged.connect(regapAll);

workspace.windowList().forEach(watch);
workspace.windowAdded.connect(watch);
