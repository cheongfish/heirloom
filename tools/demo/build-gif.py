"""Assemble the demo GIF from rendered terminal frames and dashboard screenshots.
usage: python build-gif.py <work dir> <out.gif> [--start-work-sec S] [--handoff-done-sec S]
       [--approval-start-sec S] [--approval-end-sec S] [--intro-hold-frame N] [--sample-sec S]

The defaults are the values picked by hand for the 2026-12-28 take. Re-pick them for every
new recording (see milestones.sh and README.md).
"""
import argparse
import os

from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument('workdir')
ap.add_argument('out')
ap.add_argument('--intro-hold-frame', type=int, default=17,
                help='intro frame index held for 3.2 s: the first one after the spec is printed')
ap.add_argument('--start-work-sec', type=float, default=6.1,
                help='seconds into the recording when the request is sent and the agent starts')
ap.add_argument('--handoff-done-sec', type=float, default=83,
                help='last frame at or before this second is the finished handoff report')
ap.add_argument('--approval-start-sec', type=float, default=109,
                help='first second of the approval being applied, after the dashboard closes')
ap.add_argument('--approval-end-sec', type=float, default=121.5,
                help='last second of the approval scene')
ap.add_argument('--sample-sec', type=float, default=3,
                help='seconds of real time between frames kept while the agent works')
args = ap.parse_args()
R, OUT = args.workdir, args.out
W, H = 960, 600
FONT = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 15)

frames = []  # (image, ms)


def add(path, ms, badge=None):
    im = Image.open(path).convert('RGB').resize((W, H), Image.LANCZOS)
    if badge:
        d = ImageDraw.Draw(im)
        tw = d.textlength(badge, font=FONT)
        x0, y0 = W - tw - 40, 40
        d.rounded_rectangle((x0, y0, x0 + tw + 20, y0 + 26), radius=13, fill=(255, 111, 15))
        d.text((x0 + 10, y0 + 4), badge, font=FONT, fill='white')
    frames.append((im, ms))


# 1. intro: show the spec, then start claude
intro = sorted(os.listdir(f'{R}/intro-png'))
for i, f in enumerate(intro):
    hold = 3200 if i == args.intro_hold_frame else 1200 if i == len(intro) - 1 else 90
    add(f'{R}/intro-png/{f}', hold)

# 2. claude session
png = sorted(os.listdir(f'{R}/png'))
t = [int(f[:-4]) for f in png]
t0 = t[0]
sec = lambda i: (t[i] - t0) / 1000
handoff_done = max(i for i in range(len(png)) if sec(i) <= args.handoff_done_sec)
approval = [i for i in range(len(png)) if args.approval_start_sec <= sec(i) <= args.approval_end_sec]
# end before the spec deletion diff
approval = [i for i in approval if 'Deleted' not in open(f"{R}/frames/{png[i][:-4]}.ans", encoding='utf8').read()]

# typing the request: real speed
start_work = next(i for i in range(len(png)) if sec(i) >= args.start_work_sec)
for i in range(1, start_work):
    add(f'{R}/png/{png[i]}', 150)
add(f'{R}/png/{png[start_work]}', 900)

# the work: fast-forward, one frame per --sample-sec of real time, each shown 160 ms
FF = round(args.sample_sec / 0.16 / 10) * 10
last = sec(start_work)
for i in range(start_work + 1, handoff_done):
    if sec(i) - last >= args.sample_sec:
        add(f'{R}/png/{png[i]}', 160, f'▶▶ {FF}×')
        last = sec(i)
add(f'{R}/png/{png[handoff_done]}', 3800)

# 3. dashboard
for f in sorted(os.listdir(f'{R}/shots')):
    hold = int(f.split('-')[1])
    add(f'{R}/shots/{f}', hold * 1000 if hold > 1 else 900)
dashboard = [im for im, _ in frames[-len(os.listdir(f'{R}/shots')):]]

# 4. back in the terminal: the approval is applied
for i in approval[:-1]:
    add(f'{R}/png/{png[i]}', 250)
add(f'{R}/png/{png[approval[-1]]}', 3500)

# One palette for every frame, so unchanged pixels keep their index and each frame stores only what changed.
sample = [im for k, (im, ms) in enumerate(frames) if ms >= 900 or k % 4 == 0]
mosaic = Image.new('RGB', (W, H * len(sample)))
for k, im in enumerate(sample):
    mosaic.paste(im, (0, H * k))
base = mosaic.quantize(colors=176, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
# The dashboard's coloured areas (badges, changed words) carry meaning but are small and would lose to
# the greys: they get 80 colours of their own.
vivid = [c for im in dashboard for n, c in im.getcolors(W * H) if max(c) - min(c) >= 25 for _ in range(min(n, 200))]
strip = Image.new('RGB', (len(vivid), 1))
strip.putdata(vivid)
extra = strip.quantize(colors=80, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
palette = Image.new('P', (1, 1))
palette.putpalette(base.getpalette()[:176 * 3] + extra.getpalette()[:80 * 3])
pal = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im, _ in frames]
pal[0].save(OUT, save_all=True, append_images=pal[1:], duration=[ms for _, ms in frames], loop=0, optimize=True, disposal=1)
print(len(frames), 'frames', sum(ms for _, ms in frames) / 1000, 's', os.path.getsize(OUT) // 1024, 'KB')
