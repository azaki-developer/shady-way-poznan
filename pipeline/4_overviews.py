"""Step 4. Zoomed-out versions of the shadow tiles. Usage: python 4_overviews.py ../docs/shade/07 14 11"""
import sys, os, glob, numpy as np
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
LUT = np.array([[0, 0, 0, 0], [22, 38, 84, 50], [22, 38, 84, 100], [22, 38, 84, 150]], 'uint8')
def level(a):
    root, z = a; done = {}
    for f in glob.glob(f'{root}/{z}/*/*.webp'):
        x, y = int(os.path.basename(os.path.dirname(f))), int(os.path.basename(f)[:-5]); done.setdefault((x // 2, y // 2), []).append((x, y, f))
    for (X, Y), l in done.items():
        A = np.zeros((1024, 1024), 'float32')
        for x, y, f in l:
            im = Image.open(f); al = np.array(im.convert('RGBA'))[:, :, 3] / 150.; A[(y % 2) * 512:(y % 2) * 512 + 512, (x % 2) * 512:(x % 2) * 512 + 512] = al
        m = np.round(A.reshape(512, 2, 512, 2).mean((1, 3)) * 3).clip(0, 3).astype('uint8'); p = Image.fromarray(LUT[m], 'RGBA')
        os.makedirs(f'{root}/{z-1}/{X}', exist_ok=True); p.save(f'{root}/{z-1}/{X}/{Y}.webp', lossless=True, quality=60, method=4)
def main():
    r, z1, z0 = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); T = sorted(glob.glob(r + '/????'))
    with ProcessPoolExecutor(6) as ex:
        for z in range(z1, z0, -1): list(ex.map(level, [(t, z) for t in T]))
    print(len(T), 'times')
if __name__ == '__main__': main()
