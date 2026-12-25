'use strict';
// Divide as janelas em grade pelos monitores. Nunca sobrepõe: com muitas janelas, a escala diminui.
const COMFORT = { width: 760, height: 520 };
const MIN_SCALE = 0.5;
const ROOMY = 0.8;

function bestGrid(count, area) {
  let best = null;
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const width = Math.floor(area.width / cols);
    const height = Math.floor(area.height / rows);
    const fit = Math.min(width / COMFORT.width, height / COMFORT.height);
    if (!best || fit > best.fit) best = { cols, rows, width, height, fit };
  }
  return best;
}

// Cada nova janela vai para o monitor em que ela ficará maior.
function share(count, areas) {
  const counts = areas.map(() => 0);
  for (let i = 0; i < count; i++) {
    let target = 0;
    let fit = -1;
    areas.forEach((area, n) => {
      const f = bestGrid(counts[n] + 1, area).fit;
      if (f > fit + 0.001) { fit = f; target = n; }
    });
    counts[target]++;
  }
  return counts;
}

// Devolve a escala dos navegadores e a posição de cada janela, já nas unidades deles.
// Todas têm o mesmo tamanho, para um clique cair no mesmo lugar em todas.
function arrangeWindows(count, areas, fixedScale) {
  const counts = share(count, areas);
  const grids = counts.map((n, i) => (n ? bestGrid(n, areas[i]) : null));
  const used = grids.filter(Boolean);
  const width = Math.min(...used.map((g) => g.width));
  const height = Math.min(...used.map((g) => g.height));
  const fit = Math.min(width / COMFORT.width, height / COMFORT.height);
  const scale = fixedScale || Math.max(MIN_SCALE, Math.min(1, Math.floor(fit * 20) / 20));
  const cells = grids.flatMap((g, n) => Array.from({ length: counts[n] }, (_, i) => ({
    left: Math.round((areas[n].x + (i % g.cols) * g.width) / scale),
    top: Math.round((areas[n].y + Math.floor(i / g.cols) * g.height) / scale),
    width: Math.floor(width / scale),
    height: Math.floor(height / scale),
  })));
  return { scale, cells };
}

// Quantas janelas cabem num monitor sem reduzir demais a página.
function capacity(area) {
  let n = 1;
  while (bestGrid(n + 1, area).fit >= ROOMY) n++;
  return n;
}

// Usa só o monitor escolhido se ele ainda existir e as janelas couberem bem nele; senão, usa todos.
function pickAreas(count, areas, monitor) {
  const chosen = monitor && areas.find((a) => a.id === monitor);
  return chosen && count <= capacity(chosen) ? [chosen] : areas;
}

module.exports = { arrangeWindows, capacity, pickAreas };
