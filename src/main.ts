const canvas = document.querySelector('#airport');
const status = document.querySelector('#render-status');
const context = canvas instanceof HTMLCanvasElement ? canvas.getContext('2d') : null;

if (context === null) {
  if (status !== null) {
    status.textContent = 'Canvas 2D is unavailable in this browser.';
  }
} else {
  context.fillStyle = '#15352f';
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);

  context.fillStyle = '#303a46';
  context.fillRect(96, 180, 768, 120);

  context.strokeStyle = '#fff';
  context.lineWidth = 4;
  context.setLineDash([24, 16]);
  context.beginPath();
  context.moveTo(120, 240);
  context.lineTo(840, 240);
  context.stroke();
}
