"""Voice every line of a lines.json with Gemini TTS (voice Leda), retrying the
model's occasional "tried to generate text" refusals.

    python3 scripts/lesson-films/film/tts-lines.py <dir with lines.json> <ru|en> [voice]
"""
import json, os, subprocess, sys, time
here = os.path.dirname(os.path.abspath(__file__))
d, lang = sys.argv[1], sys.argv[2]
voice = sys.argv[3] if len(sys.argv) > 3 else 'Leda'
STYLE = {
    'ru': "Ты — Бип, маленький весёлый робот-друг, ведущий детской передачи про динозавров и роботов. Прочитай вслух ТОЛЬКО текст ниже, ничего не добавляя: по-русски, живо, тепло и с восторгом, короткими фразами, как ведущий детского шоу для ребёнка восьми лет. Чётко произноси слова, делай маленькие паузы на многоточиях и тире.",
    'en': "You are Bip, a cheerful little robot friend who hosts a kids' TV show about dinosaurs and robots. Read aloud ONLY the text below, adding nothing: in English, lively, warm and excited, in short phrases, like a kids' show host talking to an eight-year-old. Pronounce clearly, with small pauses at ellipses and dashes.",
}[lang]
lines = json.load(open(os.path.join(d, 'lines.json')))
for attempt in range(4):
    procs = []
    for l in lines:
        out = os.path.join(d, f"{l['id']}.wav")
        if os.path.exists(out): continue
        procs.append((l['id'], subprocess.Popen(['node', os.path.join(here, 'gemini-tts.mjs'), voice, out, STYLE, ('Текст: ' if lang == 'ru' else 'Text: ') + l['text']], stdout=subprocess.PIPE, stderr=subprocess.PIPE)))
    if not procs: break
    for i, p in procs:
        o, e = p.communicate(); print(lang, i, 'ok' if p.returncode == 0 else 'retry: ' + e.decode()[:80])
    time.sleep(1)
missing = [l['id'] for l in lines if not os.path.exists(os.path.join(d, f"{l['id']}.wav"))]
print('missing:', missing)
