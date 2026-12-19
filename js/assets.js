window.AssetStore = {
  sprites: {}, // id -> { canvas, dataUrl, width, height }

  /**
   * Removes outer white background using edge flood-fill so inner white
   * clothing (e.g. kurtas & sarees) stays completely intact.
   */
  extractTransparentSprite(img) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);

    try {
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      const visited = new Uint8Array(w * h);
      const stack = [];

      const isNearWhite = (idx) => {
        const p = idx * 4;
        return data[p] > 232 && data[p + 1] > 232 && data[p + 2] > 232;
      };

      // Seed flood-fill from all 4 borders
      for (let x = 0; x < w; x++) {
        stack.push(x);
        stack.push((h - 1) * w + x);
      }
      for (let y = 1; y < h - 1; y++) {
        stack.push(y * w);
        stack.push(y * w + (w - 1));
      }

      while (stack.length > 0) {
        const idx = stack.pop();
        if (visited[idx]) continue;
        visited[idx] = 1;

        if (!isNearWhite(idx)) continue;

        // Make pixel transparent
        data[idx * 4 + 3] = 0;

        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0 && !visited[idx - 1]) stack.push(idx - 1);
        if (x < w - 1 && !visited[idx + 1]) stack.push(idx + 1);
        if (y > 0 && !visited[idx - w]) stack.push(idx - w);
        if (y < h - 1 && !visited[idx + w]) stack.push(idx + w);
      }

      // Soften 1px fringe around removed pixels
      for (let i = 0; i < w * h; i++) {
        if (data[i * 4 + 3] === 0) continue;
        const x = i % w;
        const y = (i - x) / w;
        const hasTransparentNeighbor =
          (x > 0 && data[(i - 1) * 4 + 3] === 0) ||
          (x < w - 1 && data[(i + 1) * 4 + 3] === 0) ||
          (y > 0 && data[(i - w) * 4 + 3] === 0) ||
          (y < h - 1 && data[(i + w) * 4 + 3] === 0);
        if (hasTransparentNeighbor && data[i * 4] > 205 && data[i * 4 + 1] > 205 && data[i * 4 + 2] > 205) {
          data[i * 4 + 3] = 90;
        }
      }

      ctx.putImageData(imgData, 0, 0);
      return { canvas, dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
    } catch (err) {
      // Fallback if opened via file:// with tainted canvas restrictions
      return { canvas: img, dataUrl: img.src, width: w, height: h };
    }
  },

  trimTransparent(sprite) {
    const src = sprite.canvas;
    if (!src || typeof src.getContext !== 'function') return sprite;
    const w = src.width;
    const h = src.height;
    const ctx = src.getContext('2d', { willReadFrequently: true });
    try {
      const data = ctx.getImageData(0, 0, w, h).data;
      let minX = w, minY = h, maxX = -1, maxY = -1;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (data[(y * w + x) * 4 + 3] > 12) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX || maxY < minY) return sprite;
      const cw = maxX - minX + 1;
      const ch = maxY - minY + 1;
      const out = document.createElement('canvas');
      out.width = cw;
      out.height = ch;
      out.getContext('2d').drawImage(src, minX, minY, cw, ch, 0, 0, cw, ch);
      return { canvas: out, dataUrl: out.toDataURL('image/png'), width: cw, height: ch };
    } catch {
      return sprite;
    }
  },

  async loadAll(onProgress) {
    const steps = [
      { id: 'namo', msg: "Polishing Namo's spectacles..." },
      { id: 'raga', msg: "Warming up Raga's sneakers..." },
      { id: 'deede', msg: "Lacing Deede's iconic chappals..." },
      { id: 'baba', msg: "Charging Baba's sunglasses..." }
    ];

    const total = steps.length + 5;
    let completed = 0;

    const report = (msg) => {
      const pct = Math.min(100, Math.round((completed / total) * 100));
      onProgress(pct, msg);
    };

    report('Loading 3D Namo model & running rig...');
    for (let i = 0; i < 30 && !window.Namo3D; i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    if (window.Namo3D) {
      await window.Namo3D.preload();
    }
    completed++;
    report('3D model ready!');

    for (const step of steps) {
      report(step.msg);
      const charDef = window.CHARACTERS.find((c) => c.id === step.id);
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          this.sprites[step.id] = this.extractTransparentSprite(img);
          completed++;
          report(step.msg);
          resolve();
        };
        img.onerror = () => {
          completed++;
          resolve();
        };
        img.src = charDef.image;
      });
      await new Promise((r) => setTimeout(r, 180));
    }

    report('Tuning Kal Tak media OB van...');
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.sprites.kalTakVan = this.trimTransparent(this.extractTransparentSprite(img));
        completed++;
        report('Kal Tak OB van ready!');
        resolve();
      };
      img.onerror = () => {
        completed++;
        resolve();
      };
      img.src = 'assets/obstacles/kal_tak_van.jpg';
    });

    report('Assembling chasing media crowd...');
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.sprites.reportersCrowd = this.trimTransparent(this.extractTransparentSprite(img));
        completed++;
        report('Reporters ready to chase!');
        resolve();
      };
      img.onerror = () => {
        completed++;
        resolve();
      };
      img.src = 'assets/obstacles/reporters_crowd.jpg';
    });

    report('Building 3-lane metro tracks...');
    completed++;
    await new Promise((r) => setTimeout(r, 220));

    completed = total;
    report('Ready for the rally!');
    await new Promise((r) => setTimeout(r, 240));
  }
};
