export const BATTLE_GRID_STORAGE_PREFIX = "farm-vs-monsters-battle-grid-stage-";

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
      const edges = [[polygon[0], polygon[1]], [polygon[1], polygon[2]], [polygon[2], polygon[3]], [polygon[3], polygon[0]]];
      const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (cross(edges[0][0], edges[0][1], edges[1][1]) * cross(edges[2][0], edges[2][1], edges[3][1]) >= 0 ||
          cross(edges[1][0], edges[1][1], edges[2][1]) * cross(edges[3][0], edges[3][1], edges[0][1]) >= 0) {
        return { valid: false, reason: "يجب أن تبقى حدود كل خلية رباعية غير متقاطعة." };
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

export function gridCellCenter(nodes, col, row) {
  const polygon = [nodes[row][col], nodes[row][col + 1], nodes[row + 1][col + 1], nodes[row + 1][col]];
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

export function loadStageGrid(stage, fallbackNodes) {
  if (typeof window === "undefined") return cloneGridNodes(fallbackNodes);
  try {
    const raw = window.localStorage.getItem(BATTLE_GRID_STORAGE_PREFIX + Number(stage));
    if (!raw) return cloneGridNodes(fallbackNodes);
    const parsed = JSON.parse(raw);
    const candidate = parsed?.controlPoints || parsed;
    return validateGridNodes(candidate).valid ? cloneGridNodes(candidate) : cloneGridNodes(fallbackNodes);
  } catch {
    return cloneGridNodes(fallbackNodes);
  }
}
