"""Render original campaign additions in the workshop's side-view projection."""
from pathlib import Path
import math
import re
import random
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SPRITES = ROOT / "src/assets/sprites/campaign"
SPRITES.mkdir(exist_ok=True)
CATALOG = (ROOT / "src/game/campaign.js").read_text()
MODELS = re.findall(r"\['([A-Z]\d\d)','[^']+','(\w+)','#([\da-f]+)'", CATALOG)
ORIGINALS = {"N01","N03","C01","C03","F01","F02","F03","E01","E02","E03","B01","B02","S01","D01","U01"}
ZONES = "highsky atmosphere redplanet asteroids giant icegiant systemedge nearstar twins rainbow crystal cluster cometgarden blueabyss galaxy nebulasea unknown frontier".split()
SIZE = 192
SILVER = (167,183,187)
GOLD = (224,170,93)
BLACK = (48,54,68)


def mix(a, b, weight):
    return tuple(int(x + (y-x)*weight) for x,y in zip(a,b))


def palette(hexcode):
    return tuple(int(hexcode[i:i+2],16) for i in range(0,6,2))


def shade(color, factor, gloss=0):
    lit = tuple(min(255, int(c*factor+gloss)) for c in color)
    return lit


def lathe(draw, profile, color, center=96):
    """Paint a revolved profile with directional light and rim bevels."""
    for (start,r0),(end,r1) in zip(profile,profile[1:]):
        for y in range(start,end+1):
            t=(y-start)/max(1,end-start)
            radius=round(r0+(r1-r0)*t)
            for x in range(-radius,radius+1):
                u=x/max(1,radius)
                normal=math.sqrt(max(0,1-u*u))
                light=.54+.5*normal-.23*u
                gloss=18*math.exp(-((u+.42)/.26)**2)
                if y==start or x in (-radius,radius):
                    light *= .82
                draw.point((center+x,y),shade(color,light,gloss))


def band(draw, y, width, color, height=8, center=96):
    lathe(draw,[(y,width-2),(y+2,width),(y+height-2,width),(y+height,width-2)],color,center)
    draw.arc((center-width,y-3,center+width,y+4),180,360,fill=shade(color,1.08,19),width=1)


def rivets(draw, points):
    for x,y in points:
        draw.ellipse((x-3,y-3,x+3,y+3),fill=(67,77,82),outline=(99,98,91),width=1)
        draw.ellipse((x-2,y-2,x+1,y+1),fill=(216,214,178))


def window(draw, box, color):
    x,y,x1,y1=box
    draw.ellipse((x-5,y-5,x1+5,y1+5),fill=BLACK,outline=(226,198,144),width=4)
    for yy in range(y,y1+1):
        gradient=mix(mix(color,(218,248,247),.43),mix(color,BLACK,.74),(yy-y)/(y1-y))
        dy=(yy-(y+y1)/2)/((y1-y)/2)
        r=(x1-x)/2*math.sqrt(max(0,1-dy*dy))
        draw.line(((x+x1)/2-r,yy,(x+x1)/2+r,yy),fill=gradient,width=1)
    draw.arc((x+3,y+3,x1-3,y1-3),192,310,fill=(242,255,244),width=3)


def crystal(draw, x, y, w, h, color):
    points=[(x,y-h),(x+w,y-h//2),(x+w//2,y+h),(x-w//2,y+h),(x-w,y-h//2)]
    draw.polygon(points,fill=shade(color,.66),outline=shade(color,.51),width=2)
    draw.polygon([points[0],points[1],(x,y+2),points[4]],fill=shade(color,1.12,12))
    draw.polygon([points[1],points[2],(x,y+2)],fill=shade(color,.9))
    draw.line((points[0],(x,y+2),points[3]),fill=shade(color,1.27,20),width=2)


def make_model(identifier, kind, color, level):
    image=Image.new("RGBA",(192,192))
    draw=ImageDraw.Draw(image)
    number=int(identifier[1:])
    metal=mix(color,SILVER,.63)
    trim=mix(color,GOLD,.67) if number%2 else metal
    if kind=="nose":
        top={2:34,4:7,5:14}[number]
        neck={2:39,4:17,5:29}[number]
        lathe(draw,[(top,2),(top+8,15),(77,neck),(132,69),(176,72)],color)
        if number==5:
            for x, direction in [(40,-1),(152,1)]:
                draw.polygon([(96,62),(x,110),(x+18*direction,171),(96,155)],fill=shade(color,.8),outline=GOLD,width=2)
            crystal(draw,96,123,12,24,(237,169,230))
        band(draw,166,73,trim,15)
        rivets(draw,[(59,173),(96,173),(132,173)])
    elif kind=="cabin":
        if number==4:
            lathe(draw,[(40,35),(54,53),(97,67),(144,65),(174,44)],color)
            lathe(draw,[(17,31),(27,47),(65,43),(83,32)],color,116)
            draw.ellipse((147,45,181,70),fill=(229,126,56),outline=(143,76,45),width=2)
            window(draw,(56,71,122,133),(134,197,200))
            draw.ellipse((125,31,135,42),fill=BLACK)
        else:
            lathe(draw,[(18,23),(26,45),(55,68),(100,73),(146,58),(175,42)],color)
            window(draw,(46,47,146,137),color)
            draw.line((96,50,96,129),fill=shade(metal,1.08),width=5)
        band(draw,171,47,trim,14)
    elif kind=="tank":
        if number==4:
            for c in [58,134]:
                lathe(draw,[(15,20),(26,36),(159,35),(178,23)],color,c)
                for y in [35,139,166]: band(draw,y,35,trim,12,c)
            draw.rounded_rectangle((76,44,116,146),8,fill=shade(metal,.61),outline=shade(metal,1.12),width=2)
        else:
            width={5:63,6:68,7:64,8:74}[number]
            lathe(draw,[(12,width-25),(24,width-9),(46,width),(151,width),(175,width-13),(181,width-25)],color)
            for y in ([25,61,103,145] if number==6 else [24,145]):
                band(draw,y,width+1,metal,12)
            if number==8:
                crystal(draw,96,95,24,43,(255,213,134))
            elif number==7:
                window(draw,(70,56,123,139),(192,142,230))
            else:
                draw.rounded_rectangle((66,65,123,133),12,fill=shade(color,.75),outline=shade(color,1.12,18),width=2)
                for k in range(4): draw.line((76,81+k*11,113,81+k*11),fill=shade(color,1.15,21),width=3)
        band(draw,177,49,trim,10)
    elif kind=="engine":
        upper={4:70,5:42,6:61,7:64,8:72,9:66}[number]
        foot={4:81,5:46,6:73,7:62,8:79,9:70}[number]
        lathe(draw,[(12,45),(24,upper),(76,upper-4),(119,upper-26)],color)
        lathe(draw,[(96,26),(110,39),(152,foot-10),(174,foot),(182,foot-3)],metal)
        band(draw,19,upper,trim,14)
        band(draw,166,foot,trim,12)
        draw.ellipse((98-foot,176,94+foot,189),fill=BLACK,outline=shade(color,1.2,15),width=3)
        if number in (7,8,9):
            crystal(draw,96,73,23,37,mix(color,(77,237,253),.44))
        else:
            for x in [65,96,127]:
                draw.rounded_rectangle((x-4,51,x+4,91),3,fill=mix(color,(231,248,244),.69),outline=shade(color,.5))
        if number in (6,7,9):
            band(draw,120,51,mix(color,(89,216,255),.58),8)
    elif kind=="boost":
        if number==5:
            profile=[(10,27),(24,35),(48,26),(65,32),(75,64),(143,66),(161,44)]
        else:
            tip={3:42,4:24,6:8}[number]
            profile=[(9,8),(21,tip),(46,62),(131,67),(151,40),(167,30)]
        lathe(draw,profile,color)
        lathe(draw,[(145,30),(164,43),(179,53),(185,45)],metal)
        band(draw,108,66,trim,14)
        band(draw,173,53,trim,11)
        draw.ellipse((46,178,146,189),fill=BLACK,outline=shade(color,1.13),width=2)
        draw.polygon([(107,53),(80,88),(98,88),(85,114),(117,76),(101,76)],fill=shade(color,1.16,31))
    elif kind=="fin":
        points={2:[(10,38),(91,48),(179,145),(32,164),(12,147)],
                3:[(8,33),(100,44),(184,109),(142,111),(160,158),(100,132),(66,172),(10,145)],
                4:[(8,26),(112,51),(171,107),(184,150),(103,140),(68,173),(8,149)],
                5:[(12,21),(120,44),(181,88),(182,145),(107,171),(9,139)]}[number]
        draw.polygon(points,fill=shade(color,.71),outline=shade(color,.54),width=3)
        draw.polygon([(15,40),(points[1][0],points[1][1]+6),(points[2][0]-8,points[2][1]+4),(38,120),(14,141)],
                     fill=shade(color,1.03),outline=shade(color,1.15,18),width=3)
        draw.line([(32,120),(113,105),(150,119)],fill=trim,width=5)
        band(draw,58,11,metal,79,21)
        rivets(draw,[(22,68),(22,119),(88,110)])
    elif kind=="joint":
        lathe(draw,[(10,69),(22,86),(167,86),(182,69)],color)
        for y in [13,77,155]: band(draw,y,87,trim,23)
        for x in (43,73,102,132,151):
            draw.rounded_rectangle((x-6,43,x+5,137),4,fill=shade(color,.58),outline=shade(color,1.15,8),width=2)
        if number>=3: draw.line((27,104,161,104),fill=mix(color,(221,253,250),.64),width=6)
    elif kind=="hull":
        lathe(draw,[(12,48),(30,70),(154,70),(178,50)],color)
        for y in ([24,52,80,108,136] if number==1 else [18,52,124,159]):
            band(draw,y,70,trim,11)
        if number in (2,3):
            draw.rounded_rectangle((57,68,135,126),9,fill=shade(color,.77),outline=shade(metal,1.25,8),width=3)
            rivets(draw,[(62,75),(130,75),(62,120),(130,120)])
        if number==4:
            crystal(draw,97,96,38,47,color)
            crystal(draw,54,111,12,22,mix(color,SILVER,.38))
        band(draw,172,49,metal,11)
    elif kind=="module":
        lathe(draw,[(17,51),(29,65),(146,65),(170,49)],color)
        band(draw,21,62,trim,13)
        band(draw,148,62,trim,14)
        accent=mix(color,(195,251,253),.55)
        if number in (3,4):
            draw.ellipse((30,46,160,139),fill=BLACK,outline=trim,width=6)
            draw.ellipse((40,54,150,131),outline=accent,width=8)
            draw.arc((43,52,148,132),190,280,fill=(236,255,254),width=4)
            if number==4: crystal(draw,95,95,16,44,accent)
        elif number==2:
            window(draw,(48,54,143,130),color)
            draw.line((65,103,83,83,98,103,124,74),fill=(220,250,169),width=6)
        else:
            crystal(draw,96,95,28,47,(248,213,111))

    if level>1:
        # Keep the outline and hard points stable and add visible hardware inside it.
        alpha=image.getchannel("A")
        overlay=Image.new("RGBA",image.size)
        tune=ImageDraw.Draw(overlay)
        level_trim=mix(trim,(236,223,174),.38)
        add_y=139 if kind in {"nose","cabin"} else 43 if kind in {"boost","engine","joint"} else 143
        band(tune,add_y,69,level_trim,7+level*2)
        for x in (51,72,97,120,143):
            tune.rounded_rectangle((x-4,add_y+2,x+3,add_y+9),2,fill=shade(level_trim,.76),outline=shade(level_trim,1.17))
        if level>=3:
            for x in [39,153]:
                tune.rounded_rectangle((x-9,69,x+9,129),7,fill=shade(metal,.82),outline=shade(metal,1.16,13),width=2)
                rivets(tune,[(x,75),(x,121)])
        if level>=4:
            shine=mix(color,(255,246,186),.65)
            for x in [52,141]:
                tune.rounded_rectangle((x-3,78,x+3,116),3,fill=shine)
        if level==5:
            for y in [121,131]:
                band(tune,y,70,mix(level_trim, (255,223,124),.30),5)
        image.paste(overlay,(0,0),Image.composite(overlay.getchannel("A"),Image.new("L",image.size),alpha))
    # Trim the transparent canvas so the geometry uses the full rendered outline.
    image=image.crop(image.getbbox())
    return image.resize((144,144),Image.Resampling.LANCZOS)


def world(key, index):
    rng=random.Random(index+199)
    hue=[(104,195,231),(108,170,224),(224,117,72),(162,147,157),(232,181,113),(133,222,215),
         (100,103,188),(254,190,115),(209,171,148),(204,126,206),(107,225,230),(194,173,241),
         (117,193,255),(87,127,245),(199,161,233),(138,114,208),(160,202,240),(235,215,177)][index]
    image=Image.new("RGBA",(256,256))
    draw=ImageDraw.Draw(image)
    if index in (3,10):
        for j in range(8):
            x,y=rng.randint(43,218),rng.randint(44,211)
            crystal(draw,x,y,rng.randint(7,22),rng.randint(12,47),mix(hue,(223,236,230),j/15))
        return image.resize((192,192),Image.Resampling.LANCZOS)
    cloud=index in (9,11,12,13,14,15,16,17)
    orb=(128,126,90 if not cloud else 96)
    pixels=image.load()
    for y in range(256):
        for x in range(256):
            px=(x-orb[0])/orb[2]
            py=(y-orb[1])/orb[2]
            radius=math.hypot(px,py)
            if cloud:
                drift=math.sin(5.3*px+6*py)+.5*math.sin(11*px-8*py)+.3*math.sin(23*px+py*29)
                light=max(0,1-radius)**1.4
                alpha=int(min(1,(.54+.35*drift)*light*1.7)*255)
                if alpha>0: pixels[x,y]=(*shade(hue,.8+light*.23+drift*.19,17),alpha)
            elif radius<1:
                z=math.sqrt(1-radius*radius)
                light=max(.12,.79*z-.38*px-.37*py)
                bands=math.sin(18*py+math.sin(7*px)*.65+py*px*4)
                grain=math.sin(px*54)*math.sin(py*69)*.02
                rgb=shade(hue,.39+light*.67+(.14*bands if index in (2,4,5) else .045*bands)+grain,12)
                pixels[x,y]=(*rgb,int(min(1, (1-radius)*45)*255))
    if cloud or index in (6,7,8):
        draw=ImageDraw.Draw(image)
        for j in range(38 if cloud else 15):
            x,y=rng.randint(26,230),rng.randint(22,231)
            if math.hypot(x-128,y-128)>109: continue
            r=rng.choice([1,1,1,2,3])
            draw.ellipse((x-r,y-r,x+r,y+r),fill=(*mix(hue,(255,252,238),.8),210))
        if index in (7,8,14,17):
            for x,y,r in [(119,104,7),(171,151,5)] if index==8 else [(130,121,7)]:
                draw.line((x-15,y,x+15,y),fill=(*hue,147),width=2)
                draw.line((x,y-15,x,y+15),fill=(*hue,147),width=2)
                draw.ellipse((x-r,y-r,x+r,y+r),fill=(255,248,209,255))
    return image.resize((192,192),Image.Resampling.LANCZOS)


def tundra():
    rng=random.Random(822)
    width,height=1200,690
    image=Image.new("RGB",(width,height))
    draw=ImageDraw.Draw(image)
    for y in range(height):
        draw.line((0,y,width,y),fill=mix((13,31,64),(111,199,218),min(1,y/height*1.17)))
    for i in range(95):
        x,y=rng.randrange(width),rng.randrange(390)
        draw.ellipse((x,y,x+2,y+2),fill=(197,233,248))
    aurora=Image.new("RGBA",image.size)
    lights=ImageDraw.Draw(aurora)
    for i in range(58):
        points=[(x,200+49*math.sin(x/182)+27*math.sin(x/315)+i*2) for x in range(-10,width+15,8)]
        lights.line(points,fill=(72+i,220,172+i, max(0,105-int(abs(i-20)*3.3))),width=4)
    image=Image.alpha_composite(image.convert("RGBA"),aurora.filter(ImageFilter.GaussianBlur(8)))
    draw=ImageDraw.Draw(image)
    for band in range(3):
        base=487+band*51
        x=-38
        while x<width:
            span=rng.randrange(100,270)
            peak=(x+span*.43,base-rng.randrange(56,158))
            draw.polygon([(x,base+42),peak,(x+span,base+60),(x+span,height),(x,height)],
                         fill=mix((57,112,159),(154,219,239),band/3))
            draw.polygon([peak,(x+span*.11,base+38),(x+span*.51,base+12)],
                         fill=mix((160,221,238),(216,245,249),band/3))
            x+=int(span*.77)
    draw.polygon([(0,647),(412,595),(637,604),(990,575),(1200,617),(1200,690),(0,690)],fill=(180,232,244))
    draw.line((0,665,400,631,680,645,1040,599,1200,625),fill=(229,251,249),width=4)
    image.convert("RGB").save(SPRITES/"ldinia-surface.webp",quality=83)


for identifier,kind,hexcode in MODELS:
    if identifier not in ORIGINALS:
        for level in range(1,6):
            make_model(identifier,kind,palette(hexcode),level).save(SPRITES/f"{identifier.lower()}-{level}.webp",quality=88)
for index,key in enumerate(ZONES):
    world(key,index).save(SPRITES/f"{key}.webp",quality=87)
tundra()

paths={key:f"assets/sprites/campaign/{key}.webp" for key in [*ZONES,"ldinia-surface"]}
for identifier,_,_ in MODELS:
    if identifier not in ORIGINALS:
        for level in range(1,6):
            key=f"{identifier.lower()}-{level}"
            paths[key]=f"assets/sprites/campaign/{key}.webp"
js=ROOT/"src/assets/campaign-art.js"
js.write_text("const campaignArtwork = {\n"+"".join(f"  '{key}':'{value}',\n" for key,value in paths.items())+"};\n","utf-8")
