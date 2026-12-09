"""Single-frame outliers: a frame that differs from both neighbours far more than the neighbours differ from each other.
    python outliers.py video.mp4"""
import sys, subprocess, numpy as np

W, H = 240, 135
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-vf', 'scale=%d:%d:flags=area' % (W, H), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                     capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).astype(np.float32)
n = len(x)
score = np.zeros(n); step = np.zeros(n); black = []
for i in range(1, n - 1):
    a = np.abs(x[i] - x[i - 1]).mean(); b = np.abs(x[i] - x[i + 1]).mean(); c = np.abs(x[i + 1] - x[i - 1]).mean()
    score[i] = min(a, b) - c * 0.75
    step[i] = a
print('%d frames' % n)
order = np.argsort(score)[::-1][:12]
for i in order:
    print('frame %5d  t %6.2f  excess %5.1f  step %5.1f' % (i, i / 60, score[i], step[i]))
same = [i for i in range(1, n) if np.abs(x[i] - x[i - 1]).mean() < 0.02]
print('repeated frames:', len(same), same[:10])
print('mean level first/last: %.1f %.1f' % (x[0].mean(), x[-1].mean()))
