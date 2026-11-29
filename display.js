(() => {
  'use strict';
  const PI = Math.PI;
  function stroke(ctx, path, color, width) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(new Path2D(path));
  }
  function dot(ctx, x, y, r, color) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * PI); ctx.fillStyle = color; ctx.fill();
  }
  function icon(element, name = element.dataset.icon) {
    const canvas = element.firstElementChild || document.createElement('canvas');
    const size = 72;
    canvas.width = canvas.height = size; canvas.setAttribute('aria-hidden', 'true');
    if (!canvas.parentNode) element.append(canvas);
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    ctx.scale(size / 24, size / 24); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const color = getComputedStyle(element).color;
    const paths = {
      globe:'M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z M3.5 12 H20.5 M12 3 C7 7 7 17 12 21 C17 17 17 7 12 3Z',
      controls:'M3 7 H8 M13 7 H21 M3 17 H14 M19 17 H21 M13 7 A2.5 2.5 0 1 1 8 7 A2.5 2.5 0 1 1 13 7Z M19 17 A2.5 2.5 0 1 1 14 17 A2.5 2.5 0 1 1 19 17Z',
      speaker:'M3.5 9 H7 L12.5 4.8 V19.2 L7 15 H3.5 Z M16.1 8.2 C18.6 10.2 18.6 13.8 16.1 15.8 M18.7 5.1 C23 8.9 23 15.1 18.7 18.9',
      silent:'M3.5 9 H7 L12.5 4.8 V19.2 L7 15 H3.5Z M16 9 L21 15 M21 9 L16 15',
      tap:'M7 8.5 A5 5 0 0 1 17 8.5 M9.7 8.5 A2.3 2.3 0 1 1 14.3 8.5 M10.3 15.3 V9.7 C10.3 7.8 13.1 7.8 13.1 9.7 V13 L16.7 13.6 C18.5 13.9 19.3 15 19 16.8 L18.2 21 H10 L6.4 16.2 C5.5 14.9 6.9 13.4 8.2 14.2Z'
    };
    stroke(ctx, paths[name], color, 1.6);
  }

  class Pendulum {
    constructor(canvas) {
      this.canvas = canvas; this.angle = -0.66;
      this.base = document.createElement('canvas');
      this.resize = this.resize.bind(this);
      if (window.ResizeObserver) { this.observer = new ResizeObserver(this.resize); this.observer.observe(canvas); }
      else window.addEventListener('resize', this.resize);
      this.resize();
    }
    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      this.canvas.width = this.base.width = Math.round(rect.width * dpr);
      this.canvas.height = this.base.height = Math.round(rect.height * dpr);
      this.scale = Math.min(this.canvas.width / 260, this.canvas.height / 165);
      this.x = this.canvas.width / 2; this.y = this.canvas.height / 2 + 57 * this.scale;
      const ctx = this.base.getContext('2d'); if (!ctx) return;
      ctx.translate(this.x, this.y); ctx.scale(this.scale, this.scale);
      const sweep = .88;
      const arc = (rad, color, width, angle = sweep) => {
        ctx.beginPath(); ctx.arc(0,0,rad,-PI/2-angle,-PI/2+angle); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
      };
      arc(123,'#84a18c',1); arc(105,'#72947e',.8); arc(91,'#4f7262',.75,.84);
      for (let j=-12;j<=12;j++) {
        const a=j * sweep/12, long=j%4===0;
        ctx.beginPath(); ctx.moveTo(Math.sin(a)*121,-Math.cos(a)*121);
        ctx.lineTo(Math.sin(a)*(long?109:115),-Math.cos(a)*(long?109:115));
        ctx.strokeStyle=long?'#c5d5b9':'#7e9985'; ctx.lineWidth=long?1.7:.9; ctx.stroke();
      }
      ctx.setLineDash([2,5]); stroke(ctx,'M0 -88 V-16','#698675',.9); ctx.setLineDash([]);
      // The dashed guides and endpoints show the two limits of the beat swing.
      for (const side of [-1,1]) {
        const a=side*.66;
        dot(ctx,Math.sin(a)*131,-Math.cos(a)*131,2.3,'#d5b27f');
      }
      arc(21,'#759583',1,1.17); stroke(ctx,'M-35 4 H-18 M18 4 H35','#678574',1);
      this.draw(this.angle);
    }
    draw(angle) {
      this.angle = angle;
      if (!this.scale) return;
      const ctx = this.canvas.getContext('2d'); if (!ctx) return;
      ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,this.canvas.width,this.canvas.height); ctx.drawImage(this.base,0,0);
      ctx.translate(this.x,this.y); ctx.scale(this.scale,this.scale); ctx.save(); ctx.rotate(angle);
      ctx.fillStyle='rgba(8,27,22,.34)'; ctx.fill(new Path2D('M-2 2 L2 -125 L7 3Z'));
      const rod=ctx.createLinearGradient(-3,0,4,0); rod.addColorStop(0,'#cba16a'); rod.addColorStop(.42,'#fff0c3'); rod.addColorStop(1,'#a98755');
      ctx.fillStyle=rod; ctx.fill(new Path2D('M-3 1 L-1.3 -127 Q0 -130 1.3 -127 L3 1Z'));
      ctx.fillStyle='#a27848'; ctx.fill(new Path2D('M-6 -84 L5 -84 L7 -70 L-7 -70 Z'));
      const weight=ctx.createLinearGradient(-7,0,7,0); weight.addColorStop(0,'#ab885b'); weight.addColorStop(.4,'#f8d29a'); weight.addColorStop(1,'#d1a76c');
      ctx.fillStyle=weight; ctx.fill(new Path2D('M-5 -86 L5 -86 L7 -73 L-7 -73 Z'));
      stroke(ctx,'M-4 -83 H4 M-5 -77 H5','#99794f',.7); ctx.restore();
      dot(ctx,0,1,12,'#112e27'); dot(ctx,0,0,10,'#9fac92'); dot(ctx,0,0,8.6,'#26483c'); dot(ctx,0,0,4.2,'#ddbb89'); dot(ctx,-.8,-1,1.4,'#f7ddb7');
    }
  }
  window.MusikDisplay = { icon, Pendulum };
})();
