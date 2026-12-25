'use strict';
// 图 (a) 的三连杆模型。前两段取相邻屈曲轴间距，第三段取 DIP 至指尖的长度。
// 与网站的手模型导出一致，取到 0.1 mm。伸展零位三段共线，原点为 MCP pitch。
const lengths = handModel.offsets.slice(1).map(v => Math.round(Math.hypot(...v)*10)/10);

function pose(q) {
  let a = 0, x = 0, y = 0;
  const joints = [[0, 0]];
  for (let i = 0; i < 3; i++) {
    a += q[i];
    x += lengths[i] * Math.sin(a);
    y += lengths[i] * Math.cos(a);
    joints.push([x, y]);
  }
  const [u, v, z] = joints.slice(0, 3).map(([px, py]) => [y - py, px - x]);
  const det = (p, r) => p[0] * r[1] - p[1] * r[0];
  const w = Math.hypot(det(u, v), det(u, z), det(v, z)) / 100;
  return {joints, x, y, w};
}

// 以 MCP 为原点。工作空间内屈边的终点和 MCP 是参考圆的两个直径端点。
function circle(x,y) {
  return {x: x/2, y: y/2, r: Math.hypot(x,y)/2};
}
