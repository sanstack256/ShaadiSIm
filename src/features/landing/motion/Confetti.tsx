const COLORS = ['#ff666d', '#fbbebf', '#1cffff', '#b5f5f4', '#ffb347'];
export type Burst = ReturnType<typeof createBurst>;

export function createBurst(x: number, y: number) {
  return Array.from({ length: 90 }, (_, index) => {
    const angle = (-125 + Math.random() * 70) * Math.PI / 180;
    const speed = 500 + Math.random() * 400;
    return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, rotation: Math.random() * 12, color: COLORS[index % COLORS.length] ?? '#ff666d' };
  });
}

export function drawBurst(context: CanvasRenderingContext2D, burst: Burst, time: number) {
  context.globalAlpha = Math.min(1, (2.2 - time) * 3);
  burst.forEach((piece) => {
    context.save();
    context.translate(piece.x + piece.vx * time, piece.y + piece.vy * time + 450 * time ** 2);
    context.rotate(piece.rotation * time);
    context.fillStyle = piece.color;
    context.fillRect(-4, -6, 8, 12);
    context.restore();
  });
  context.globalAlpha = 1;
}
