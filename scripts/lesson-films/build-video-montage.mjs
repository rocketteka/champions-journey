import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BENCH } from './replicate.mjs'

const { rows } = JSON.parse(await fs.readFile(path.join(BENCH, 'costs.json'), 'utf8'))
if (rows.some(row => !row.file)) throw new Error('Wait for all five original clips before building the montage')
const font = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
const args = ['-y', '-v', 'error']
for (const row of rows) args.push('-i', path.join(BENCH, row.file))
args.push('-loop', '1', '-i', path.join(BENCH, 'reference.png'))
const labels = rows.map(row => `${row.name}  |  $${row.cost.toFixed(2)} / 10s`)
labels.push('ORIGAMI EXPEDITION  |  shared reference')
// Typography is rendered separately because this FFmpeg build lacks drawtext.
execFileSync('python3', ['-c', `
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
data=json.load(sys.stdin)
font=ImageFont.truetype(data['font'],20)
for i,label in enumerate(data['labels']):
 image=Image.new('RGB',(640,46),'#132c25')
 ImageDraw.Draw(image).text((18,12),label,font=font,fill='white')
 image.save(Path(data['directory'])/f'montage-title-{i}.png')
`], { input: JSON.stringify({ labels, font, directory: BENCH }) })
for (let i = 0; i < labels.length; i++) args.push('-loop', '1', '-i', path.join(BENCH, `montage-title-${i}.png`))
const filters = []
for (let i = 0; i < labels.length; i++) {
  filters.push(`[${i}:v]trim=duration=10,setpts=PTS-STARTPTS,fps=24,scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2:color=0x132c25,setsar=1[clip${i}]`)
  filters.push(`[${i + 6}:v]trim=duration=10,setpts=PTS-STARTPTS,fps=24,setsar=1[title${i}]`)
  filters.push(`[title${i}][clip${i}]vstack=inputs=2[v${i}]`)
}
filters.push('[v0][v1][v2][v3][v4][v5]xstack=inputs=6:layout=0_0|640_0|1280_0|0_406|640_406|1280_406:fill=0x132c25[out]')
const output = path.join(BENCH, 'five-model-comparison.mp4')
args.push('-filter_complex', filters.join(';'), '-map', '[out]', '-an', '-t', '10', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output)
execFileSync('ffmpeg', args, { stdio: 'inherit' })
console.log(output)
