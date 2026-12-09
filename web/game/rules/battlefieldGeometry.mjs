export function interpolateBattleCell(nodes, col, row, u, v) {
  const tl = nodes[row][col];
  const tr = nodes[row][col + 1];
  const br = nodes[row + 1][col + 1];
  const bl = nodes[row + 1][col];
  return {
    x: (1 - u) * (1 - v) * tl.x + u * (1 - v) * tr.x + u * v * br.x + (1 - u) * v * bl.x,
    y: (1 - u) * (1 - v) * tl.y + u * (1 - v) * tr.y + u * v * br.y + (1 - u) * v * bl.y,
  };
}

export function battleCellPolygon(nodes, col, row) {
  return [nodes[row][col], nodes[row][col + 1], nodes[row + 1][col + 1], nodes[row + 1][col]];
}

export function battlePointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    const crosses = ((a.y > y) !== (b.y > y)) &&
      (x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 0.000001) + a.x);
    if (crosses) inside = !inside;
  }
  return inside;
}

export function battleGridCellCenter(nodes, col, row) {
  const polygon = battleCellPolygon(nodes, col, row);
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const current = polygon[i];
    const next = polygon[(i + 1) % polygon.length];
    const cross = current.x * next.y - next.x * current.y;
    twiceArea += cross;
    cx += (current.x + next.x) * cross;
    cy += (current.y + next.y) * cross;
  }
  if (Math.abs(twiceArea) < 0.0001) {
    return interpolateBattleCell(nodes, col, row, 0.5, 0.5);
  }
  const areaFactor = 1 / (3 * twiceArea);
  return { x: cx * areaFactor, y: cy * areaFactor };
}

export function battleLanePoint(nodes, columns, rows, localX, row) {
  const safeRow = Math.max(0, Math.min(rows - 1, Math.floor(row)));
  const width = nodes[0][columns].x - nodes[0][0].x;
  const u = (localX + width / 2) / width;
  const centerIndex = u * columns - 0.5;
  const leftCol = Math.floor(centerIndex);
  const aCol = Math.max(0, Math.min(columns - 2, leftCol));
  const bCol = aCol + 1;
  const blend = centerIndex - aCol;
  const a = battleGridCellCenter(nodes, aCol, safeRow);
  const b = battleGridCellCenter(nodes, bCol, safeRow);
  return {
    x: a.x + (b.x - a.x) * blend,
    y: a.y + (b.y - a.y) * blend,
  };
}

export function battleBoardCoordinates(nodes, columns, rows, x, y) {
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const polygon = battleCellPolygon(nodes, col, row);
      if (!battlePointInPolygon(x, y, polygon)) continue;
      let u = 0.5;
      let v = 0.5;
      for (let i = 0; i < 10; i += 1) {
        const p = interpolateBattleCell(nodes, col, row, u, v);
        const pu = interpolateBattleCell(nodes, col, row, u + 0.001, v);
        const pv = interpolateBattleCell(nodes, col, row, u, v + 0.001);
        const ax = (pu.x - p.x) / 0.001;
        const ay = (pu.y - p.y) / 0.001;
        const bx = (pv.x - p.x) / 0.001;
        const by = (pv.y - p.y) / 0.001;
        const ex = x - p.x;
        const ey = y - p.y;
        const det = ax * by - bx * ay;
        if (Math.abs(det) < 0.0001) break;
        u += (ex * by - ey * bx) / det;
        v += (ey * ax - ex * bx) / det;
      }
      return { u: (col + u) / columns, v: (row + v) / rows, inside: true };
    }
  }

  const tl = nodes[0][0];
  const tr = nodes[0][columns];
  const br = nodes[rows][columns];
  const bl = nodes[rows][0];
  let u = (x - bl.x) / (br.x - bl.x || 1);
  let v = (y - tl.y) / (bl.y - tl.y || 1);
  for (let i = 0; i < 10; i += 1) {
    const p = {
      x: (1 - u) * (1 - v) * tl.x + u * (1 - v) * tr.x + u * v * br.x + (1 - u) * v * bl.x,
      y: (1 - u) * (1 - v) * tl.y + u * (1 - v) * tr.y + u * v * br.y + (1 - u) * v * bl.y,
    };
    const pu = {
      x: (1 - (u + 0.001)) * (1 - v) * tl.x + (u + 0.001) * (1 - v) * tr.x +
        (u + 0.001) * v * br.x + (1 - (u + 0.001)) * v * bl.x,
      y: (1 - (u + 0.001)) * (1 - v) * tl.y + (u + 0.001) * (1 - v) * tr.y +
        (u + 0.001) * v * br.y + (1 - (u + 0.001)) * v * bl.y,
    };
    const pv = {
      x: (1 - u) * (1 - (v + 0.001)) * tl.x + u * (1 - (v + 0.001)) * tr.x +
        u * (v + 0.001) * br.x + (1 - u) * (v + 0.001) * bl.x,
      y: (1 - u) * (1 - (v + 0.001)) * tl.y + u * (1 - (v + 0.001)) * tr.y +
        u * (v + 0.001) * br.y + (1 - u) * (v + 0.001) * bl.y,
    };
    const ax = (pu.x - p.x) / 0.001;
    const ay = (pu.y - p.y) / 0.001;
    const bx = (pv.x - p.x) / 0.001;
    const by = (pv.y - p.y) / 0.001;
    const ex = x - p.x;
    const ey = y - p.y;
    const det = ax * by - bx * ay;
    if (Math.abs(det) < 0.0001) break;
    u += (ex * by - ey * bx) / det;
    v += (ey * ax - ex * bx) / det;
  }
  return { u, v, inside: false };
}
