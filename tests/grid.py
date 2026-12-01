import sys
from PIL import Image
pre, n, cols, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
ims = [Image.open(f'{pre}_{k:02d}.png').convert('RGB') for k in range(1, n + 1)]
w, h = ims[0].size; rows = (n + cols - 1) // cols
o = Image.new('RGB', (w * cols, h * rows), (40, 40, 40))
for i, im in enumerate(ims): o.paste(im, ((i % cols) * w, (i // cols) * h))
o.save(out)
