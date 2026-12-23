export function cloneGridNodes(nodes) {
  return nodes.map((row) => row.map(({ x, y }) => ({ x: Number(x), y: Number(y) })));
}

export function validateGridNodes(nodes, columns = 8, rows = 5) {
  if (!Array.isArray(nodes) || nodes.length !== rows + 1) return { valid: false, reason: "عدد صفوف نقاط الشبكة غير صحيح." };
  if (nodes.some((line) => !Array.isArray(line) || line.length !== columns + 1)) return { valid: false, reason: "عدد أعمدة نقاط الشبكة غير صحيح." };
  if (nodes.some((line) => line.some((point) => !Number.isFinite(Number(point?.x)) || !Number.isFinite(Number(point?.y))))) {
    return { valid: false, reason: "تحتوي الشبكة على إحداثيات غير صالحة." };
  }
  let winding = 0;
  const cross = (a, b, c) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const polygon = [nodes[row][col], nodes[row][col + 1], nodes[row + 1][col + 1], nodes[row + 1][col]];
      let twiceArea = 0;
      for (let i = 0; i < 4; i += 1) {
        const a = polygon[i], b = polygon[(i + 1) % 4];
        twiceArea += Number(a.x) * Number(b.y) - Number(b.x) * Number(a.y);
      }
      if (Math.abs(twiceArea) < 8) return { valid: false, reason: "لا يمكن أن تصبح أي خلية مسطحة أو صفرية المساحة." };
      const sign = Math.sign(twiceArea);
      if (winding && sign !== winding) return { valid: false, reason: "هذا التعديل يقلب إحدى الخلايا أو يسبب تقاطعاً في الشبكة." };
      winding = sign;
      const turns = polygon.map((point, index) => cross(point, polygon[(index + 1) % 4], polygon[(index + 2) % 4]));
      if (turns.some((turn) => Math.abs(turn) < 0.001 || Math.sign(turn) !== sign)) {
        return { valid: false, reason: "يجب أن تبقى حدود كل خلية رباعية محدبة وغير متقاطعة." };
      }
    }
  }
  for (let row = 0; row <= rows; row += 1) {
    for (let col = 1; col <= columns; col += 1) {
      if (nodes[row][col].x <= nodes[row][col - 1].x) return { valid: false, reason: "لا تسمح بعكس ترتيب نقاط الخط الأفقي." };
    }
  }
  for (let col = 0; col <= columns; col += 1) {
    for (let row = 1; row <= rows; row += 1) {
      if (nodes[row][col].y <= nodes[row - 1][col].y) return { valid: false, reason: "لا تسمح بعكس ترتيب نقاط الخط الرأسي." };
    }
  }
  return { valid: true, reason: "" };
}
export function gridCellPolygon(nodes, col, row) {
  return [nodes[row][col], nodes[row][col + 1], nodes[row + 1][col + 1], nodes[row + 1][col]];
}

export function gridCellCenter(nodes, col, row) {
  const polygon = gridCellPolygon(nodes, col, row);
  let twiceArea = 0, cx = 0, cy = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const current = polygon[i], next = polygon[(i + 1) % polygon.length];
    const cross = current.x * next.y - next.x * current.y;
    twiceArea += cross;
    cx += (current.x + next.x) * cross;
    cy += (current.y + next.y) * cross;
  }
  if (Math.abs(twiceArea) < 0.0001) return {
    x: polygon.reduce((sum, point) => sum + point.x, 0) / 4,
    y: polygon.reduce((sum, point) => sum + point.y, 0) / 4
  };
  return { x: cx / (3 * twiceArea), y: cy / (3 * twiceArea) };
}

export function loadStageGrid(_stage, fallbackNodes) {
  // Durable stage geometry is loaded by Phaser's preload queue from the
  // Studio API. Never let a stale browser-local draft override that source.
  return cloneGridNodes(fallbackNodes);
}
export function resolveGridCellFromBoardCoordinates(
  coordinates,
  columns = 8,
  rows = 5,
  previousCell = null,
  boundaryEpsilon = 0.0005
) {
  const u = Number(coordinates?.u);
  const v = Number(coordinates?.v);
  if (!Number.isFinite(u) || !Number.isFinite(v) ||
      !Number.isInteger(columns) || columns < 1 ||
      !Number.isInteger(rows) || rows < 1 ||
      !Number.isFinite(boundaryEpsilon) || boundaryEpsilon < 0) {
    throw new RangeError("INVALID_GRID_BOARD_COORDINATES");
  }
  const resolveAxis = (normalized, count, previousIndex) => {
    const position = normalized * count;
    const boundary = Math.round(position);
    // Retain the prior cell only inside a very narrow shared-edge band.
    if (Number.isInteger(previousIndex) &&
        previousIndex >= 0 && previousIndex < count &&
        Math.abs(position - boundary) <= boundaryEpsilon &&
        (previousIndex === boundary - 1 || previousIndex === boundary)) {
      return previousIndex;
    }
    return Math.max(0, Math.min(count - 1, Math.floor(position + 1e-8)));
  };
  return {
    col: resolveAxis(u, columns, previousCell?.col),
    row: resolveAxis(v, rows, previousCell?.row),
    inside: coordinates?.inside === true
  };
}
