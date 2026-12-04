import json,subprocess,pathlib
from PIL import Image,ImageDraw,ImageFont
root=pathlib.Path(__file__).resolve().parents[1]
s=(root/'index.html').read_text()
start=s.index('    const FULL_LESSONS = ')+len('    const FULL_LESSONS = ')
end=s.index('\n};',start)+2
lessons=json.loads(s[start:end])
out=root/'videos';out.mkdir(exist_ok=True)
font='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
fb='/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
if not pathlib.Path(fb).exists():fb=font
font_title=ImageFont.truetype(fb,57);font_body=ImageFont.truetype(font,42);font_small=ImageFont.truetype(font,27);font_label=ImageFont.truetype(fb,29)
def wrap(draw,text,font,maxw):
 lines=[];line=''
 for c in text:
  if draw.textbbox((0,0),line+c,font=font)[2]>maxw:
   lines.append(line);line=c
  else:line+=c
 if line:lines.append(line)
 return lines
for day in ('1','2'):
 for i,v in enumerate(lessons[day]['videos'],1):
  folder=pathlib.Path('/tmp')/f'ai-pm-slide-{day}-{i}';folder.mkdir(exist_ok=True)
  cards=[('今天要学什么',v['title']+'。'+v['goal'])]+[(f'要点 {j}',p) for j,p in enumerate(v['summary'],1)]+[('边看边记',v['notePrompt'])]
  for k,(heading,body) in enumerate(cards):
   im=Image.new('RGB',(1280,720),'#f4faf0');d=ImageDraw.Draw(im)
   d.rounded_rectangle((38,35,1242,685),radius=38,fill='#ffffff',outline='#dcebd7',width=3)
   d.rounded_rectangle((72,68,390,118),radius=18,fill='#57b832')
   d.text((91,71),f'DAY {day} · 中文微课',font=font_label,fill='white')
   d.text((76,145),heading,font=font_title,fill='#25324b')
   d.line((76,239,1204,239),fill='#dcebd7',width=3)
   lines=wrap(d,body,font_body,1080)
   y=270
   for line in lines:
    d.text((80,y),line,font=font_body,fill='#43556d');y+=66
   d.text((76,619),f'2026-12-04 制作 · 依据微软中文讲义（更新 {v["updated"]}）',font=font_small,fill='#71829a')
   d.text((1140,619),f'{k+1}/{len(cards)}',font=font_small,fill='#71829a')
   im.save(folder/f'{k:02d}.png')
  listing=folder/'slides.txt'
  with listing.open('w') as f:
   for k in range(len(cards)):
    f.write(f"file '{folder/f'{k:02d}.png'}'\nduration 12\n")
   f.write(f"file '{folder/f'{len(cards)-1:02d}.png'}'\n")
  filename=out/f'day{day}-{i}.mp4'
  subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',str(listing),'-vsync','vfr','-c:v','libx264','-pix_fmt','yuv420p','-crf','27','-movflags','+faststart',str(filename)],check=True)
  print(filename.name,filename.stat().st_size)
