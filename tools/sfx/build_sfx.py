"""Rebuild apps/client/public/sfx/*.mp3 from the downloaded source recordings.

Usage: python build_sfx.py <source-dir> <out-dir> [cue ...]
Needs numpy and ffmpeg. Sources are the original files from Pixabay / Mixkit / Freesound / Kenney
(see apps/client/public/sfx/CREDITS.md for ids and licences), named as the sfx-sources
skill downloads them (e.g. px_352466_Gunshot.mp3). Name cues after the directories to rebuild only
those (their sources are then the only ones needed).

Each cue: cut from `at` (then snapped to the first transient), keep at most `dur` seconds,
short fade-in, fade-out over the last `fade` seconds, peak-normalise to `peak` dBFS, mono 44.1 kHz MP3.
Loops are made periodic with an equal-power crossfade and written 0.25 s longer than one
period so the engine can loop a window that never touches MP3 encoder padding.
"""
import glob, os, subprocess, sys
import numpy as np

SR = 44100
SRC, OUT = sys.argv[1], sys.argv[2]
ONLY = set(sys.argv[3:])

# id: (source prefix, at, dur, peak dBFS, fade-out s[, snap to transient])
CUES = {
    # ---- guns (one recording per weapon; the engine varies pitch per shot)
    'gun_kestrel': ('px_42734', 0, .45, -5, .2),
    'gun_halberd': ('fs_212607', 0, .4, -5, .2),
    'gun_vandal':  ('fs_212601', 0, .55, -5, .25),
    'gun_wisp':    ('px_203471', 0, .3, -5, .12),
    'gun_stratus': ('fs_258198', 0, .2, -5.5, .08),
    'gun_hornet':  ('px_352466', 0, .35, -6, .15),
    'gun_p9':      ('px_7152', 0, .5, -5.5, .25),
    'gun_relay':   ('fs_427592', 0, .5, -5.5, .25),
    'gun_rook':    ('px_233473', 0, .8, -4.5, .4),
    'gun_breaker': ('px_6746', 0, 1.1, -3.5, .5),
    'gun_longbow': ('px_5989', 0, 1.3, -3, .6),
    'gun_talon':   ('px_99749', 0, 1.0, -3.5, .5),
    'gun_helix':   ('px_230500', 0, .4, -6, .18),
    'gun_quasar':  ('px_316416', 0, .6, -5.5, .3),
    # ---- weapon handling
    'pump':     ('mk_1665', 0, .32, -5, .05),
    'bolt':     ('fs_204204', 0, 1.15, -5, .1),
    'mag_out':  ('px_6248', 0, .22, -7, .06),
    'mag_in':   ('px_6248', .27, .3, -6, .08),
    'shell':    ('px_87813', 0, .35, -8, .1),
    'switch':   ('px_6904', 0, .5, -9, .2),
    'slash':    ('mk_1487', 0, .25, -4, .08),
    # ---- movement
    'step_0':   ('px_6265', .25, .2, -7, .08),
    'step_1':   ('px_6265', 3.14, .2, -7, .08),
    'step_2':   ('px_6265', 4.09, .2, -7, .08),
    'step_3':   ('px_6265', 6.04, .2, -7, .08),
    'jump':     ('mk_1461', 0, .3, -9, .12),
    'land':     ('px_43790', 0, .35, -3, .12),
    'mantle':   ('fs_735421', 0, .42, -8, .15),
    'pad':      ('mk_2608', 0, .55, -3, .2),
    'slide_start': ('fs_420392', 4.5, 1.25, -6, .6),
    # ---- combat feedback
    'hit':      ('fs_570335', 0, .1, -5, .04),
    'hit_head': ('fs_322640', 0, .12, -4, .05),
    'kill':     ('mk_2870', 0, .4, -4.5, .15),
    'hurt':     ('px_352040', 0, .45, -3, .2),
    'impact':   ('px_442718', 0, .35, -8, .15),
    # ---- UI / round flow
    'ui_hover': ('px_608625', 0, .1, -18, .04),
    'ui_click': ('mk_1109', 0, .18, -10, .08),
    # round countdown: a voice reads 5..1 (count_<n>), then an impact on GO
    'count_5':  ('px_47653', .05, .65, -6, .12, False),
    'count_4':  ('px_47653', 1.28, .59, -6, .12, False),
    'count_3':  ('px_47653', 2.5, .66, -6, .12, False),
    'count_2':  ('px_47653', 3.68, .67, -6, .12, False),
    'count_1':  ('px_47653', 4.98, .66, -6, .12, False),
    'launch':   ('px_188986', .1, 3.1, -6, .5, False),
    'cp':       ('mk_221', 0, .4, -6, .1),
    'spawn':    ('mk_3160', 0, 1.0, -8, .4),
    # ---- emotes
    'emote_whoosh':  ('mk_1489', .2, .9, -5, .4),
    'emote_charge':  ('px_37395', 0, 1.22, -6, .08),
    'emote_boom':    ('mk_2782', 0, 2.4, -3.5, 1.2),
    'emote_pop':     ('px_323588', 0, .3, -4, .1),
    'emote_beat':    ('px_455285', 0, .35, -3, .15),
    'emote_chime':   ('mk_600', 0, 1.6, -7, .7),
    'emote_shimmer': ('mk_871', 0, 1.0, -7, .4),
    'emote_catch':   ('mk_2167', 0, .12, -7, .05),
    # ---- crate opening: a click per item passing the marker, the latch, and a stinger per rarity
    'crate_tick':    ('kn_uiaudio-click2', 0, .05, -12, .02),
    'crate_unlock':  ('px_183945', 0, .5, -5, .15),
    'reveal_rare':   ('mk_254', 0, 1.25, -6, .5),
    'reveal_epic':   ('mk_2068', 0, 1.2, -5, .5),
}
# id: (peak dBFS, [cue spec with the layer's peak relative to the others, ...]) — real recordings mixed together
LAYERED = {
    'djump': (-6, [('px_382724', 0, .42, 0, .18), ('fs_138477', 0, .15, -6, .06)]),  # whoosh + air-burst puff
    'reveal_legendary': (-4, [('mk_2067', 0, 1.6, 0, .6), ('mk_2782', 0, 1.6, -7, .9)]),  # bling + distant impact
}
# id: (source prefix, start s, end s, integrated loudness LUFS) — stereo music, looped by the engine
MUSIC = {
    'music_menu': ('px_624631', 0, 132.3, -19),
}
# id: (source prefix, at, period s, crossfade s, peak dBFS)
LOOPS = {
    'slide_loop': ('px_103631', .8, 2.0, .5, -9),
    'wind_loop':  ('px_135538', 30.0, 6.0, 1.5, -4),
}


def load(prefix):
    path = glob.glob(os.path.join(SRC, prefix + '_*'))[0]
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def write(name, x):
    pcm = np.clip(x, -1, 1).astype(np.float32).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                    '-c:a', 'libmp3lame', '-q:a', '4', os.path.join(OUT, name + '.mp3')], input=pcm, check=True)


def peak_to(x, db):
    return x * (10 ** (db / 20) / np.abs(x).max())


def cue(prefix, at, dur, peak, fade, snap=True):
    x = load(prefix)[int(at * SR):]
    x = x - x.mean()
    if snap:  # start 3 ms before the first sample above 10 % of the clip's peak
        on = int(np.argmax(np.abs(x) > .1 * np.abs(x[:int(SR * 1.5)]).max()))
        x = x[max(0, on - int(.003 * SR)):]
    x = x[:int(dur * SR)].copy()
    fi = int(.002 * SR)
    x[:fi] *= np.linspace(0, 1, fi)
    fo = min(len(x), int(fade * SR))
    x[-fo:] *= np.cos(np.linspace(0, np.pi / 2, fo)) ** 2
    return peak_to(x, peak)


def loop(prefix, at, period, xf, peak):
    x = load(prefix)[int(at * SR):]
    P, X = int(period * SR), int(xf * SR)
    body = x[:P + X].copy()
    t = np.linspace(0, np.pi / 2, X)
    # crossfade the tail beyond one period into the head: the result is periodic with period P
    body[:X] = body[:X] * np.sin(t) + body[P:P + X] * np.cos(t)
    per = body[:P]
    per -= per.mean()
    out = np.concatenate([per, per[:int(.25 * SR)]])
    return peak_to(out, peak)


def layered(peak, layers):
    parts = [cue(*spec) for spec in layers]
    out = np.zeros(max(len(x) for x in parts))
    for x in parts:
        out[:len(x)] += x
    return peak_to(out, peak)


def music(name, prefix, start, end, lufs):
    path = glob.glob(os.path.join(SRC, prefix + '_*'))[0]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(start), '-to', str(end), '-i', path, '-af',
                    f'afade=t=in:d=0.05,afade=t=out:st={end - start - 2}:d=2,loudnorm=I={lufs}:TP=-1.5:LRA=11',
                    '-ar', str(SR), '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '112k', os.path.join(OUT, name + '.mp3')], check=True)


def wanted(table):
    return {k: v for k, v in table.items() if not ONLY or k in ONLY}


os.makedirs(OUT, exist_ok=True)
built = 0
for name, spec in wanted(CUES).items():
    write(name, cue(*spec)); built += 1
for name, spec in wanted(LOOPS).items():
    write(name, loop(*spec)); built += 1
for name, (peak, layers) in wanted(LAYERED).items():
    write(name, layered(peak, layers)); built += 1
for name, spec in wanted(MUSIC).items():
    music(name, *spec); built += 1
print(f'wrote {built} files to {OUT}')
